import { and, asc, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { getDb } from "../../../src/db/index.js";
import {
  categories,
  inventory,
  products,
  stockMovements,
  suppliers,
} from "../../../src/db/schema/index.js";
import type { PaginationMeta } from "../../../shared/types/index.js";
import { NotFoundError } from "../utils/errors.js";
import { recordActivity } from "./auditService.js";

export async function listSuppliers(params: {
  page: number;
  pageSize: number;
  search?: string;
  includeArchived?: boolean;
}) {
  const db = getDb();
  const conditions = [];

  if (!params.includeArchived) {
    conditions.push(eq(suppliers.isArchived, false));
  }
  if (params.search && params.search.trim()) {
    const q = `%${params.search.trim()}%`;
    conditions.push(
      or(
        ilike(suppliers.name, q),
        ilike(suppliers.email, q),
        ilike(suppliers.phone, q)
      )!
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(suppliers)
    .where(whereClause);

  const rows = await db
    .select({
      id: suppliers.id,
      name: suppliers.name,
      email: suppliers.email,
      phone: suppliers.phone,
      address: suppliers.address,
      isArchived: suppliers.isArchived,
      createdAt: suppliers.createdAt,
      updatedAt: suppliers.updatedAt,
      productCount: sql<number>`count(${products.id}) filter (where ${products.isActive} = true)::int`,
    })
    .from(suppliers)
    .leftJoin(products, eq(suppliers.id, products.supplierId))
    .where(whereClause)
    .groupBy(suppliers.id)
    .orderBy(asc(suppliers.name))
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

export async function getSupplierById(supplierId: string) {
  const db = getDb();
  const [supplier] = await db
    .select()
    .from(suppliers)
    .where(eq(suppliers.id, supplierId))
    .limit(1);

  if (!supplier) {
    throw new NotFoundError("Supplier not found");
  }

  const suppliedProducts = await db
    .select({
      id: products.id,
      name: products.name,
      sku: products.sku,
      unitPrice: products.unitPrice,
      isActive: products.isActive,
      categoryName: categories.name,
      quantityAvailable: inventory.quantityAvailable,
      minimumStockLevel: inventory.minimumStockLevel,
    })
    .from(products)
    .innerJoin(categories, eq(products.categoryId, categories.id))
    .innerJoin(inventory, eq(products.id, inventory.productId))
    .where(eq(products.supplierId, supplierId))
    .orderBy(asc(products.name));

  const productIds = suppliedProducts.map((p) => p.id);
  const inventoryHistory =
    productIds.length > 0
      ? await db
          .select({
            id: stockMovements.id,
            productId: stockMovements.productId,
            productName: products.name,
            sku: products.sku,
            movementType: stockMovements.movementType,
            quantity: stockMovements.quantity,
            previousQuantity: stockMovements.previousQuantity,
            newQuantity: stockMovements.newQuantity,
            reason: stockMovements.reason,
            createdAt: stockMovements.createdAt,
          })
          .from(stockMovements)
          .innerJoin(products, eq(stockMovements.productId, products.id))
          .where(inArray(stockMovements.productId, productIds))
          .orderBy(desc(stockMovements.createdAt))
          .limit(30)
      : [];

  return {
    ...supplier,
    suppliedProducts,
    inventoryHistory,
  };
}

export async function createSupplier(
  input: {
    name: string;
    email: string;
    phone: string;
    address: string;
  },
  userId: string
) {
  const db = getDb();
  const [created] = await db
    .insert(suppliers)
    .values({
      name: input.name,
      email: input.email.toLowerCase(),
      phone: input.phone,
      address: input.address,
    })
    .returning();

  await recordActivity(db, {
    userId,
    action: "SUPPLIER_CREATED",
    entityType: "supplier",
    entityId: created.id,
    details: { name: created.name, email: created.email },
  });

  return created;
}

export async function updateSupplier(
  supplierId: string,
  input: {
    name?: string;
    email?: string;
    phone?: string;
    address?: string;
    isArchived?: boolean;
  },
  userId: string
) {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(suppliers)
    .where(eq(suppliers.id, supplierId))
    .limit(1);

  if (!existing) {
    throw new NotFoundError("Supplier not found");
  }

  const updateValues: Partial<typeof suppliers.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (input.name !== undefined) updateValues.name = input.name;
  if (input.email !== undefined) updateValues.email = input.email.toLowerCase();
  if (input.phone !== undefined) updateValues.phone = input.phone;
  if (input.address !== undefined) updateValues.address = input.address;
  if (input.isArchived !== undefined) updateValues.isArchived = input.isArchived;

  const [updated] = await db
    .update(suppliers)
    .set(updateValues)
    .where(eq(suppliers.id, supplierId))
    .returning();

  await recordActivity(db, {
    userId,
    action: "SUPPLIER_UPDATED",
    entityType: "supplier",
    entityId: supplierId,
    details: input,
  });

  return updated;
}

export async function deleteSupplier(supplierId: string, userId: string) {
  const db = getDb();
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(suppliers)
      .where(eq(suppliers.id, supplierId))
      .limit(1);

    if (!existing) {
      throw new NotFoundError("Supplier not found");
    }

    const [hasProduct] = await tx
      .select({ id: products.id })
      .from(products)
      .where(eq(products.supplierId, supplierId))
      .limit(1);

    if (hasProduct) {
      const [archived] = await tx
        .update(suppliers)
        .set({ isArchived: true, updatedAt: new Date() })
        .where(eq(suppliers.id, supplierId))
        .returning();

      await recordActivity(tx, {
        userId,
        action: "SUPPLIER_ARCHIVED",
        entityType: "supplier",
        entityId: supplierId,
        details: { reason: "Retained because products reference this supplier" },
      });

      return { deleted: false, archived: true, supplier: archived };
    }

    await tx.delete(suppliers).where(eq(suppliers.id, supplierId));
    await recordActivity(tx, {
      userId,
      action: "SUPPLIER_DELETED",
      entityType: "supplier",
      entityId: supplierId,
      details: { name: existing.name },
    });

    return { deleted: true, archived: false };
  });
}
