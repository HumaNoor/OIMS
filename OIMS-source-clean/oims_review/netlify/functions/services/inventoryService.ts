import { and, asc, desc, eq, gte, ilike, lte, or, sql } from "drizzle-orm";
import { getDb } from "../../../src/db/index.js";
import {
  categories,
  inventory,
  products,
  stockMovements,
  suppliers,
  users,
} from "../../../src/db/schema/index.js";
import type { MovementType, PaginationMeta } from "../../../shared/types/index.js";
import { ConflictError, NotFoundError, ValidationError } from "../utils/errors.js";
import { createNotification, recordActivity } from "./auditService.js";

export async function listInventory(params: {
  page: number;
  pageSize: number;
  search?: string;
  lowStockOnly?: boolean;
  categoryId?: string;
}) {
  const db = getDb();
  const conditions = [eq(products.isActive, true)];

  if (params.lowStockOnly) {
    conditions.push(lte(inventory.quantityAvailable, inventory.minimumStockLevel));
  }
  if (params.categoryId) {
    conditions.push(eq(products.categoryId, params.categoryId));
  }
  if (params.search && params.search.trim()) {
    const q = `%${params.search.trim()}%`;
    conditions.push(or(ilike(products.name, q), ilike(products.sku, q))!);
  }

  const whereClause = and(...conditions);

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(inventory)
    .innerJoin(products, eq(inventory.productId, products.id))
    .where(whereClause);

  const rows = await db
    .select({
      inventoryId: inventory.id,
      productId: products.id,
      productName: products.name,
      sku: products.sku,
      unitPrice: products.unitPrice,
      categoryName: categories.name,
      supplierName: suppliers.name,
      quantityAvailable: inventory.quantityAvailable,
      minimumStockLevel: inventory.minimumStockLevel,
      updatedAt: inventory.updatedAt,
    })
    .from(inventory)
    .innerJoin(products, eq(inventory.productId, products.id))
    .innerJoin(categories, eq(products.categoryId, categories.id))
    .innerJoin(suppliers, eq(products.supplierId, suppliers.id))
    .where(whereClause)
    .orderBy(asc(inventory.quantityAvailable), asc(products.name))
    .limit(params.pageSize)
    .offset((params.page - 1) * params.pageSize);

  const items = rows.map((r) => ({
    ...r,
    totalValue: (Number(r.unitPrice) * r.quantityAvailable).toFixed(2),
    isLowStock: r.quantityAvailable <= r.minimumStockLevel,
  }));

  const meta: PaginationMeta = {
    page: params.page,
    pageSize: params.pageSize,
    total: count,
    totalPages: Math.max(1, Math.ceil(count / params.pageSize)),
  };

  return { items, meta };
}

export async function adjustInventory(
  input: {
    productId: string;
    movementType: Extract<
      MovementType,
      "RESTOCK" | "ADJUSTMENT_IN" | "ADJUSTMENT_OUT" | "RETURN"
    >;
    quantity: number;
    reason: string;
    minimumStockLevel?: number;
  },
  userId: string
) {
  const db = getDb();

  return db.transaction(async (tx) => {
    // Row-level lock on inventory row
    const lockedRows = await tx
      .select({
        id: inventory.id,
        productId: inventory.productId,
        quantityAvailable: inventory.quantityAvailable,
        minimumStockLevel: inventory.minimumStockLevel,
      })
      .from(inventory)
      .where(eq(inventory.productId, input.productId))
      .for("update");

    const inv = lockedRows[0];
    if (!inv) {
      throw new NotFoundError("Inventory record not found for product");
    }

    const [product] = await tx
      .select({ id: products.id, name: products.name, sku: products.sku })
      .from(products)
      .where(eq(products.id, input.productId))
      .limit(1);

    if (!product) {
      throw new NotFoundError("Product not found");
    }

    const isDecrement = input.movementType === "ADJUSTMENT_OUT";
    const previousQuantity = inv.quantityAvailable;
    const newQuantity = isDecrement
      ? previousQuantity - input.quantity
      : previousQuantity + input.quantity;

    if (newQuantity < 0) {
      throw new ConflictError(
        `Adjustment would result in negative stock (${newQuantity}). Available: ${previousQuantity}, Requested reduction: ${input.quantity}.`
      );
    }

    const nextMinLevel =
      input.minimumStockLevel !== undefined
        ? input.minimumStockLevel
        : inv.minimumStockLevel;

    if (nextMinLevel < 0) {
      throw new ValidationError("Minimum stock level cannot be negative");
    }

    const [updatedInv] = await tx
      .update(inventory)
      .set({
        quantityAvailable: newQuantity,
        minimumStockLevel: nextMinLevel,
        updatedAt: new Date(),
      })
      .where(eq(inventory.id, inv.id))
      .returning();

    const [movement] = await tx
      .insert(stockMovements)
      .values({
        productId: input.productId,
        movementType: input.movementType,
        quantity: input.quantity,
        previousQuantity,
        newQuantity,
        reason: input.reason,
        userId,
      })
      .returning();

    if (newQuantity <= nextMinLevel) {
      await createNotification(tx, {
        type: "LOW_STOCK",
        severity: newQuantity === 0 ? "critical" : "warning",
        title: `Low Stock Alert: ${product.name}`,
        message: `${product.name} (${product.sku}) stock is now ${newQuantity} units (minimum: ${nextMinLevel}).`,
        referenceType: "product",
        referenceId: product.id,
      });
    }

    await recordActivity(tx, {
      userId,
      action: "INVENTORY_ADJUSTED",
      entityType: "inventory",
      entityId: inv.id,
      details: {
        productId: product.id,
        sku: product.sku,
        movementType: input.movementType,
        quantity: input.quantity,
        previousQuantity,
        newQuantity,
        reason: input.reason,
      },
    });

    return {
      inventory: updatedInv,
      movement,
    };
  });
}

export async function listStockMovements(params: {
  page: number;
  pageSize: number;
  productId?: string;
  movementType?: string;
  search?: string;
  startDate?: string;
  endDate?: string;
}) {
  const db = getDb();
  const conditions = [];

  if (params.productId) {
    conditions.push(eq(stockMovements.productId, params.productId));
  }
  if (params.movementType) {
    conditions.push(eq(stockMovements.movementType, params.movementType));
  }
  if (params.startDate) {
    conditions.push(gte(stockMovements.createdAt, new Date(params.startDate)));
  }
  if (params.endDate) {
    const end = new Date(params.endDate);
    end.setHours(23, 59, 59, 999);
    conditions.push(lte(stockMovements.createdAt, end));
  }
  if (params.search && params.search.trim()) {
    const q = `%${params.search.trim()}%`;
    conditions.push(
      or(
        ilike(products.name, q),
        ilike(products.sku, q),
        ilike(stockMovements.reason, q)
      )!
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(stockMovements)
    .innerJoin(products, eq(stockMovements.productId, products.id))
    .where(whereClause);

  const rows = await db
    .select({
      id: stockMovements.id,
      productId: stockMovements.productId,
      productName: products.name,
      sku: products.sku,
      movementType: stockMovements.movementType,
      quantity: stockMovements.quantity,
      previousQuantity: stockMovements.previousQuantity,
      newQuantity: stockMovements.newQuantity,
      referenceId: stockMovements.referenceId,
      reason: stockMovements.reason,
      userId: stockMovements.userId,
      userName: users.fullName,
      createdAt: stockMovements.createdAt,
    })
    .from(stockMovements)
    .innerJoin(products, eq(stockMovements.productId, products.id))
    .innerJoin(users, eq(stockMovements.userId, users.id))
    .where(whereClause)
    .orderBy(desc(stockMovements.createdAt))
    .limit(params.pageSize)
    .offset((params.page - 1) * params.pageSize);

  const meta: PaginationMeta = {
    page: params.page,
    pageSize: params.pageSize,
    total: count,
    totalPages: Math.max(1, Math.ceil(count / params.pageSize)),
  };

  return { items: rows, meta };
}
