import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "../src/db/schema/index.js";
import * as relations from "../src/db/relations/index.js";
import { setTestDb, type AppDatabase } from "../src/db/index.js";
import { seedDatabase } from "../scripts/seed.js";
import { routeApiRequest } from "../netlify/functions/api/router.js";
import { executeAiDatabaseTool } from "../netlify/functions/services/aiService.js";
import { ROLE_NAMES, ROLE_PERMISSIONS_MAP, type AuthUser } from "../shared/types/index.js";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret-minimum-32-chars-long-oims";

let pglite: PGlite;
let db: AppDatabase;
let adminToken = "";
let managerToken = "";
let staffToken = "";

async function apiFetch(
  apiPath: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
    headers?: Record<string, string>;
  } = {}
) {
  const headers: Record<string, string> = {
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    ...options.headers,
  };
  const req = new Request(`http://localhost:8888/api${apiPath}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const res = await routeApiRequest(req);
  const text = await res.text();
  let json: Record<string, unknown> | null = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, text, json };
}

describe("OIMS End-to-End Integration Suite (PostgreSQL + Drizzle + API)", () => {
  beforeAll(async () => {
    pglite = new PGlite();
    const drizzleInstance = drizzle(pglite, {
      schema: { ...schema, ...relations },
    });
    db = drizzleInstance as unknown as AppDatabase;
    setTestDb(db);

    // Apply generated Drizzle migration SQL directly to real PostgreSQL engine
    const migrationPath = path.resolve(
      process.cwd(),
      "drizzle",
      "0000_hard_micromax.sql"
    );
    const migrationSql = fs.readFileSync(migrationPath, "utf-8");
    const statements = migrationSql
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter(Boolean);

    for (const stmt of statements) {
      await pglite.exec(stmt);
    }

    await seedDatabase(db);

    const loginAdmin = await apiFetch("/auth/login", {
      method: "POST",
      body: { email: "admin@oims.enterprise", password: "OimsAdmin2026!" },
    });
    expect(loginAdmin.status).toBe(200);
    adminToken = (loginAdmin.json?.data as { token: string }).token;

    const loginMgr = await apiFetch("/auth/login", {
      method: "POST",
      body: { email: "inventory@oims.enterprise", password: "OimsAdmin2026!" },
    });
    expect(loginMgr.status).toBe(200);
    managerToken = (loginMgr.json?.data as { token: string }).token;

    const loginStaff = await apiFetch("/auth/login", {
      method: "POST",
      body: { email: "staff@oims.enterprise", password: "OimsAdmin2026!" },
    });
    expect(loginStaff.status).toBe(200);
    staffToken = (loginStaff.json?.data as { token: string }).token;
  });

  afterAll(async () => {
    setTestDb(null);
    await pglite.close();
  });

  it("verifies database health and authenticated session retrieval", async () => {
    const health = await apiFetch("/health");
    expect(health.status).toBe(200);
    expect((health.json?.data as { status: string }).status).toBe("healthy");

    const me = await apiFetch("/auth/me", { token: adminToken });
    expect(me.status).toBe(200);
    expect((me.json?.data as { user: { roleName: string } }).user.roleName).toBe(
      ROLE_NAMES.ADMIN
    );

    const unauth = await apiFetch("/products");
    expect(unauth.status).toBe(401);
  });

  it("enforces role-based authorization (RBAC) across Staff, Manager, and Admin", async () => {
    // Staff cannot access user management, settings write, or product creation
    const staffUsers = await apiFetch("/users", { token: staffToken });
    expect(staffUsers.status).toBe(403);

    const staffCreateProd = await apiFetch("/products", {
      method: "POST",
      token: staffToken,
      body: {
        name: "Unauthorized Product",
        sku: "UNAUTH-01",
        categoryId: "00000000-0000-0000-0000-000000000001",
        supplierId: "00000000-0000-0000-0000-000000000001",
        unitPrice: 10,
        initialStock: 5,
        minimumStockLevel: 2,
      },
    });
    expect(staffCreateProd.status).toBe(403);

    // Inventory Manager cannot access user management
    const mgrUsers = await apiFetch("/users", { token: managerToken });
    expect(mgrUsers.status).toBe(403);

    // Admin can access user management
    const adminUsers = await apiFetch("/users", { token: adminToken });
    expect(adminUsers.status).toBe(200);
  });

  it("enforces login rate limiting after repeated failed attempts", async () => {
    const targetEmail = "ratelimit@oims.enterprise";
    for (let i = 0; i < 5; i++) {
      const attempt = await apiFetch("/auth/login", {
        method: "POST",
        body: { email: targetEmail, password: "WrongPassword123!" },
      });
      expect(attempt.status).toBe(401);
    }

    const blocked = await apiFetch("/auth/login", {
      method: "POST",
      body: { email: targetEmail, password: "WrongPassword123!" },
    });
    expect(blocked.status).toBe(429);
  });

  it("supports full Product, Supplier, Customer, and Inventory adjustment flows while preventing negative stock", async () => {
    const cats = await apiFetch("/categories", { token: managerToken });
    const categoryId = (cats.json?.data as Array<{ id: string }>)[0].id;

    // Create Supplier
    const supRes = await apiFetch("/suppliers", {
      method: "POST",
      token: managerToken,
      body: {
        name: "Test Vendor Labs",
        email: "vendor@testlabs.example.com",
        phone: "+1-555-0100",
        address: "100 Test Way",
      },
    });
    expect(supRes.status).toBe(201);
    const supplierId = (supRes.json?.data as { id: string }).id;

    // Create Product with 10 initial units
    const prodRes = await apiFetch("/products", {
      method: "POST",
      token: managerToken,
      body: {
        name: "Precision Optical Switch",
        sku: "TEST-OPT-10",
        categoryId,
        supplierId,
        unitPrice: 125.5,
        initialStock: 10,
        minimumStockLevel: 3,
      },
    });
    expect(prodRes.status).toBe(201);
    const productId = (prodRes.json?.data as { id: string }).id;

    // Prevent negative inventory adjustment
    const badAdjust = await apiFetch("/inventory/adjust", {
      method: "POST",
      token: managerToken,
      body: {
        productId,
        movementType: "ADJUSTMENT_OUT",
        quantity: 25,
        reason: "Attempt negative stock",
      },
    });
    expect(badAdjust.status).toBe(409);

    // Valid restock (+5 -> 15)
    const restock = await apiFetch("/inventory/adjust", {
      method: "POST",
      token: managerToken,
      body: {
        productId,
        movementType: "RESTOCK",
        quantity: 5,
        reason: "Supplier shipment PO-900",
      },
    });
    expect(restock.status).toBe(200);

    const detail = await apiFetch(`/products/${productId}`, { token: managerToken });
    expect((detail.json?.data as { quantityAvailable: number }).quantityAvailable).toBe(15);

    // Supplier cannot be hard-deleted because product references it -> archived instead
    const delSup = await apiFetch(`/suppliers/${supplierId}`, {
      method: "DELETE",
      token: managerToken,
    });
    expect(delSup.status).toBe(200);
    expect((delSup.json?.data as { archived: boolean }).archived).toBe(true);
  });

  it("handles Order creation, stock deduction, idempotency, cancellation stock restoration, and prevents overselling", async () => {
    const custRes = await apiFetch("/customers", {
      method: "POST",
      token: staffToken,
      body: {
        fullName: "Transactional Test Buyer",
        email: "buyer@txtest.example.com",
        phone: "+1-555-0299",
        address: "500 Ledger Ave",
      },
    });
    expect(custRes.status).toBe(201);
    const customerId = (custRes.json?.data as { id: string }).id;

    const cats = await apiFetch("/categories", { token: adminToken });
    const categoryId = (cats.json?.data as Array<{ id: string }>)[0].id;
    const sups = await apiFetch("/suppliers", { token: adminToken });
    const supplierId = (sups.json?.data as Array<{ id: string }>)[0].id;

    // Create scarce product with exactly 5 units
    const scarceProd = await apiFetch("/products", {
      method: "POST",
      token: adminToken,
      body: {
        name: "Limited Edge GPU",
        sku: "GPU-SCARCE-05",
        categoryId,
        supplierId,
        unitPrice: 500,
        initialStock: 5,
        minimumStockLevel: 2,
      },
    });
    expect(scarceProd.status).toBe(201);
    const productId = (scarceProd.json?.data as { id: string }).id;

    // Idempotent order creation (qty 3 -> leaves 2 units)
    const idemKey = "idem-order-key-123456";
    const order1 = await apiFetch("/orders", {
      method: "POST",
      token: staffToken,
      body: {
        customerId,
        items: [{ productId, quantity: 3 }],
        discountAmount: 50,
        taxRate: 0.1,
        idempotencyKey: idemKey,
      },
    });
    expect(order1.status).toBe(201);
    const orderData = order1.json?.data as {
      id: string;
      subtotal: string;
      taxAmount: string;
      totalAmount: string;
    };
    expect(orderData.subtotal).toBe("1500.00");
    expect(orderData.taxAmount).toBe("145.00");
    expect(orderData.totalAmount).toBe("1595.00");

    // Duplicate submission with same idempotencyKey must replay without deducting stock again
    const order1Replay = await apiFetch("/orders", {
      method: "POST",
      token: staffToken,
      body: {
        customerId,
        items: [{ productId, quantity: 3 }],
        discountAmount: 50,
        taxRate: 0.1,
        idempotencyKey: idemKey,
      },
    });
    expect(order1Replay.status).toBe(200);

    const afterOrder1 = await apiFetch(`/products/${productId}`, {
      token: adminToken,
    });
    expect(
      (afterOrder1.json?.data as { quantityAvailable: number }).quantityAvailable
    ).toBe(2);

    // Concurrent order race test: 2 orders both requesting 2 units when only 2 remain!
    const [raceA, raceB] = await Promise.all([
      apiFetch("/orders", {
        method: "POST",
        token: staffToken,
        body: {
          customerId,
          items: [{ productId, quantity: 2 }],
          discountAmount: 0,
          taxRate: 0,
          idempotencyKey: "race-order-a-12345",
        },
      }),
      apiFetch("/orders", {
        method: "POST",
        token: staffToken,
        body: {
          customerId,
          items: [{ productId, quantity: 2 }],
          discountAmount: 0,
          taxRate: 0,
          idempotencyKey: "race-order-b-12345",
        },
      }),
    ]);

    const statuses = [raceA.status, raceB.status].sort();
    expect(statuses).toEqual([201, 409]);

    const afterRace = await apiFetch(`/products/${productId}`, {
      token: adminToken,
    });
    expect(
      (afterRace.json?.data as { quantityAvailable: number }).quantityAvailable
    ).toBe(0);

    // Cancel order1 -> must restore exactly 3 units (0 -> 3)
    const cancelRes = await apiFetch(`/orders/${orderData.id}/cancel`, {
      method: "POST",
      token: adminToken,
    });
    expect(cancelRes.status).toBe(200);

    const afterCancel = await apiFetch(`/products/${productId}`, {
      token: adminToken,
    });
    expect(
      (afterCancel.json?.data as { quantityAvailable: number }).quantityAvailable
    ).toBe(3);

    // Duplicate cancellation must be rejected and NEVER restore stock twice
    const doubleCancel = await apiFetch(`/orders/${orderData.id}/cancel`, {
      method: "POST",
      token: adminToken,
    });
    expect(doubleCancel.status).toBe(409);

    const afterDoubleCancel = await apiFetch(`/products/${productId}`, {
      token: adminToken,
    });
    expect(
      (afterDoubleCancel.json?.data as { quantityAvailable: number }).quantityAvailable
    ).toBe(3);
  });

  it("computes real Dashboard metrics, Reports, CSV export, and permission-scoped AI database tools", async () => {
    const dash = await apiFetch("/dashboard", { token: adminToken });
    expect(dash.status).toBe(200);
    const metrics = dash.json?.data as {
      totalProducts: number;
      totalOrders: number;
      totalRevenue: string;
    };
    expect(metrics.totalProducts).toBeGreaterThanOrEqual(8);
    expect(metrics.totalOrders).toBeGreaterThanOrEqual(2);
    expect(Number(metrics.totalRevenue)).toBeGreaterThan(0);

    const report = await apiFetch("/reports?type=inventory-valuation", {
      token: adminToken,
    });
    expect(report.status).toBe(200);

    const csvRes = await apiFetch("/reports/export?type=low-stock", {
      token: managerToken,
    });
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get("content-type")).toContain("text/csv");
    expect(csvRes.text).toContain("SKU");

    // AI database tools check: Admin gets valuation; Staff is restricted on valuation
    const adminUser: AuthUser = {
      id: "00000000-0000-0000-0000-000000000001",
      fullName: "Admin",
      email: "admin@oims.enterprise",
      roleId: "1",
      roleName: ROLE_NAMES.ADMIN,
      permissions: ROLE_PERMISSIONS_MAP[ROLE_NAMES.ADMIN],
      isActive: true,
      lastLoginAt: null,
    };
    const staffUser: AuthUser = {
      ...adminUser,
      roleName: ROLE_NAMES.STAFF,
      permissions: ROLE_PERMISSIONS_MAP[ROLE_NAMES.STAFF],
    };

    const adminToolRes = await executeAiDatabaseTool(
      "get_inventory_summary",
      {},
      adminUser
    );
    expect(adminToolRes.ok).toBe(true);
    expect(
      (adminToolRes.data as { totalInventoryValueUsd: string })
        .totalInventoryValueUsd
    ).not.toBe("restricted_for_role");

    const staffToolRes = await executeAiDatabaseTool(
      "get_inventory_summary",
      {},
      staffUser
    );
    expect(staffToolRes.ok).toBe(true);
    expect(
      (staffToolRes.data as { totalInventoryValueUsd: string })
        .totalInventoryValueUsd
    ).toBe("restricted_for_role");
  });
});
