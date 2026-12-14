import { and, asc, desc, eq, ilike, lte, or, sql } from "drizzle-orm";
import { getDb } from "../../../src/db/index.js";
import {
  categories,
  inventory,
  orderDetails,
  products,
  stockMovements,
  suppliers,
} from "../../../src/db/schema/index.js";
import type { PaginationMeta } from "../../../shared/types/index.js";
import { NotFoundError } from "../utils/errors.js";
import { createNotification, recordActivity } from "./auditService.js";

export async function listCategories() {
  const db = getDb();
  return db.select().from(categories).orderBy(asc(categories.name));
}

export async function createCategory(
  input: { name: string; description?: string },
  userId: string
) {
  const db = getDb();
  const [created] = await db
    .insert(categories)
    .values({
      name: input.name,
      description: input.description ?? "",
    })
    .returning();

  await recordActivity(db, {
    userId,
    action: "CATEGORY_CREATED",
    entityType: "category",
    entityId: created.id,
    details: { name: created.name },
  });

  return created;
}

export async function listProducts(params: {
  page: number;
  pageSize: number;
  search?: string;
  categoryId?: string;
  supplierId?: string;
  lowStockOnly?: boolean;
  includeInactive?: boolean;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
}) {
  const db = getDb();
  const conditions = [];

  if (!params.includeInactive) {
    conditions.push(eq(products.isActive, true));
  }
  if (params.categoryId) {
    conditions.push(eq(products.categoryId, params.categoryId));
  }
  if (params.supplierId) {
    conditions.push(eq(products.supplierId, params.supplierId));
  }
  if (params.lowStockOnly) {
    conditions.push(lte(inventory.quantityAvailable, inventory.minimumStockLevel));
  }
  if (params.search && params.search.trim()) {
    const q = `%${params.search.trim()}%`;
    conditions.push(
      or(
        ilike(products.name, q),
        ilike(products.sku, q),
        ilike(products.description, q)
      )!
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(products)
    .innerJoin(inventory, eq(products.id, inventory.productId))
    .where(whereClause);

  const dir = params.sortOrder === "asc" ? asc : desc;
  let orderByCol;
  switch (params.sortBy) {
    case "name":
      orderByCol = dir(products.name);
      break;
    case "sku":
      orderByCol = dir(products.sku);
      break;
    case "unitPrice":
      orderByCol = dir(products.unitPrice);
      break;
    case "quantityAvailable":
      orderByCol = dir(inventory.quantityAvailable);
      break;
    default:
      orderByCol = desc(products.createdAt);
  }

  const rows = await db
    .select({
      id: products.id,
      name: products.name,
      sku: products.sku,
      description: products.description,
      unitPrice: products.unitPrice,
      isActive: products.isActive,
      categoryId: products.categoryId,
      categoryName: categories.name,
      supplierId: products.supplierId,
      supplierName: suppliers.name,
      quantityAvailable: inventory.quantityAvailable,
      minimumStockLevel: inventory.minimumStockLevel,
      createdAt: products.createdAt,
      updatedAt: products.updatedAt,
    })
    .from(products)
    .innerJoin(categories, eq(products.categoryId, categories.id))
    .innerJoin(suppliers, eq(products.supplierId, suppliers.id))
    .innerJoin(inventory, eq(products.id, inventory.productId))
    .where(whereClause)
    .orderBy(orderByCol)
    .limit(params.pageSize)
    .offset((params.page - 1) * params.pageSize);

  const items = rows.map((r) => ({
    ...r,
    isLowStock: r.quantityAvailable <= r.minimumStockLevel,
    stockStatus:
      r.quantityAvailable === 0
        ? "OUT_OF_STOCK"
        : r.quantityAvailable <= r.minimumStockLevel
          ? "LOW_STOCK"
          : "IN_STOCK",
  }));

  const meta: PaginationMeta = {
    page: params.page,
    pageSize: params.pageSize,
    total: count,
    totalPages: Math.max(1, Math.ceil(count / params.pageSize)),
  };

  return { items, meta };
}

export async function getProductById(productId: string) {
  const db = getDb();
  const rows = await db
    .select({
      id: products.id,
      name: products.name,
      sku: products.sku,
      description: products.description,
      unitPrice: products.unitPrice,
      isActive: products.isActive,
      categoryId: products.categoryId,
      categoryName: categories.name,
      supplierId: products.supplierId,
      supplierName: suppliers.name,
      quantityAvailable: inventory.quantityAvailable,
      minimumStockLevel: inventory.minimumStockLevel,
      inventoryUpdatedAt: inventory.updatedAt,
      createdAt: products.createdAt,
      updatedAt: products.updatedAt,
    })
    .from(products)
    .innerJoin(categories, eq(products.categoryId, categories.id))
    .innerJoin(suppliers, eq(products.supplierId, suppliers.id))
    .innerJoin(inventory, eq(products.id, inventory.productId))
    .where(eq(products.id, productId))
    .limit(1);

  const product = rows[0];
  if (!product) {
    throw new NotFoundError("Product not found");
  }

  const recentMovements = await db
    .select()
    .from(stockMovements)
    .where(eq(stockMovements.productId, productId))
    .orderBy(desc(stockMovements.createdAt))
    .limit(20);

  return {
    ...product,
    isLowStock: product.quantityAvailable <= product.minimumStockLevel,
    recentMovements,
  };
}

export async function createProduct(
  input: {
    name: string;
    sku: string;
    categoryId: string;
    supplierId: string;
    description?: string;
    unitPrice: number;
    initialStock: number;
    minimumStockLevel: number;
  },
  userId: string
) {
  const db = getDb();

  return db.transaction(async (tx) => {
    const [cat] = await tx
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.id, input.categoryId))
      .limit(1);
    if (!cat) throw new NotFoundError("Selected category does not exist");

    const [sup] = await tx
      .select({ id: suppliers.id, isArchived: suppliers.isArchived })
      .from(suppliers)
      .where(eq(suppliers.id, input.supplierId))
      .limit(1);
    if (!sup || sup.isArchived) {
      throw new NotFoundError("Selected supplier does not exist or is archived");
    }

    const [product] = await tx
      .insert(products)
      .values({
        name: input.name,
        sku: input.sku.toUpperCase(),
        categoryId: input.categoryId,
        supplierId: input.supplierId,
        description: input.description ?? "",
        unitPrice: input.unitPrice.toFixed(2),
      })
      .returning();

    const [inv] = await tx
      .insert(inventory)
      .values({
        productId: product.id,
        quantityAvailable: input.initialStock,
        minimumStockLevel: input.minimumStockLevel,
      })
      .returning();

    if (input.initialStock > 0) {
      await tx.insert(stockMovements).values({
        productId: product.id,
        movementType: "INITIAL",
        quantity: input.initialStock,
        previousQuantity: 0,
        newQuantity: input.initialStock,
        reason: "Initial product stock setup",
        userId,
      });
    }

    if (input.initialStock <= input.minimumStockLevel) {
      await createNotification(tx, {
        type: "LOW_STOCK",
        severity: input.initialStock === 0 ? "critical" : "warning",
        title: `Low Stock Alert: ${product.name}`,
        message: `${product.name} (${product.sku}) has ${input.initialStock} units available (minimum threshold: ${input.minimumStockLevel}).`,
        referenceType: "product",
        referenceId: product.id,
      });
    }

    await recordActivity(tx, {
      userId,
      action: "PRODUCT_CREATED",
      entityType: "product",
      entityId: product.id,
      details: {
        sku: product.sku,
        name: product.name,
        initialStock: input.initialStock,
      },
    });

    return {
      ...product,
      quantityAvailable: inv.quantityAvailable,
      minimumStockLevel: inv.minimumStockLevel,
    };
  });
}

export async function updateProduct(
  productId: string,
  input: {
    name?: string;
    sku?: string;
    categoryId?: string;
    supplierId?: string;
    description?: string;
    unitPrice?: number;
    minimumStockLevel?: number;
    isActive?: boolean;
  },
  userId: string
) {
  const db = getDb();

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);

    if (!existing) {
      throw new NotFoundError("Product not found");
    }

    if (input.categoryId) {
      const [cat] = await tx
        .select({ id: categories.id })
        .from(categories)
        .where(eq(categories.id, input.categoryId))
        .limit(1);
      if (!cat) throw new NotFoundError("Category not found");
    }

    if (input.supplierId) {
      const [sup] = await tx
        .select({ id: suppliers.id })
        .from(suppliers)
        .where(eq(suppliers.id, input.supplierId))
        .limit(1);
      if (!sup) throw new NotFoundError("Supplier not found");
    }

    const updateValues: Partial<typeof products.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (input.name !== undefined) updateValues.name = input.name;
    if (input.sku !== undefined) updateValues.sku = input.sku.toUpperCase();
    if (input.categoryId !== undefined) updateValues.categoryId = input.categoryId;
    if (input.supplierId !== undefined) updateValues.supplierId = input.supplierId;
    if (input.description !== undefined) updateValues.description = input.description;
    if (input.unitPrice !== undefined)
      updateValues.unitPrice = input.unitPrice.toFixed(2);
    if (input.isActive !== undefined) updateValues.isActive = input.isActive;

    const [updated] = await tx
      .update(products)
      .set(updateValues)
      .where(eq(products.id, productId))
      .returning();

    if (input.minimumStockLevel !== undefined) {
      await tx
        .update(inventory)
        .set({
          minimumStockLevel: input.minimumStockLevel,
          updatedAt: new Date(),
        })
        .where(eq(inventory.productId, productId));
    }

    await recordActivity(tx, {
      userId,
      action: "PRODUCT_UPDATED",
      entityType: "product",
      entityId: productId,
      details: input,
    });

    return updated;
  });
}

export async function deleteProduct(productId: string, userId: string) {
  const db = getDb();

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);

    if (!existing) {
      throw new NotFoundError("Product not found");
    }

    const [referencedOrder] = await tx
      .select({ id: orderDetails.id })
      .from(orderDetails)
      .where(eq(orderDetails.productId, productId))
      .limit(1);

    if (referencedOrder) {
      // Soft-archive if historical orders reference this product
      const [archived] = await tx
        .update(products)
        .set({ isActive: false, updatedAt: new Date() })
        .where(eq(products.id, productId))
        .returning();

      await recordActivity(tx, {
        userId,
        action: "PRODUCT_ARCHIVED",
        entityType: "product",
        entityId: productId,
        details: { sku: existing.sku, reason: "Referenced in historical orders" },
      });

      return { deleted: false, archived: true, product: archived };
    }

    // Also remove stock movements if no orders reference it, or keep integrity
    const [movementRef] = await tx
      .select({ id: stockMovements.id })
      .from(stockMovements)
      .where(eq(stockMovements.productId, productId))
      .limit(1);

    if (movementRef) {
      await tx
        .update(products)
        .set({ isActive: false, updatedAt: new Date() })
        .where(eq(products.id, productId));

      await recordActivity(tx, {
        userId,
        action: "PRODUCT_ARCHIVED",
        entityType: "product",
        entityId: productId,
        details: { sku: existing.sku, reason: "Has audit stock movement history" },
      });

      return { deleted: false, archived: true };
    }

    await tx.delete(products).where(eq(products.id, productId));

    await recordActivity(tx, {
      userId,
      action: "PRODUCT_DELETED",
      entityType: "product",
      entityId: productId,
      details: { sku: existing.sku, name: existing.name },
    });

    return { deleted: true, archived: false };
  });
}
