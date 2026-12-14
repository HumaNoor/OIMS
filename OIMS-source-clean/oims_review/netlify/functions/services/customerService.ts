import { and, asc, desc, eq, ilike, ne, or, sql } from "drizzle-orm";
import { getDb } from "../../../src/db/index.js";
import { customers, orders } from "../../../src/db/schema/index.js";
import type { PaginationMeta } from "../../../shared/types/index.js";
import { NotFoundError } from "../utils/errors.js";
import { recordActivity } from "./auditService.js";

export async function listCustomers(params: {
  page: number;
  pageSize: number;
  search?: string;
  includeArchived?: boolean;
}) {
  const db = getDb();
  const conditions = [];

  if (!params.includeArchived) {
    conditions.push(eq(customers.isArchived, false));
  }
  if (params.search && params.search.trim()) {
    const q = `%${params.search.trim()}%`;
    conditions.push(
      or(
        ilike(customers.fullName, q),
        ilike(customers.email, q),
        ilike(customers.phone, q)
      )!
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(customers)
    .where(whereClause);

  const rows = await db
    .select({
      id: customers.id,
      fullName: customers.fullName,
      email: customers.email,
      phone: customers.phone,
      address: customers.address,
      isArchived: customers.isArchived,
      registrationDate: customers.registrationDate,
      updatedAt: customers.updatedAt,
      orderCount: sql<number>`coalesce(count(${orders.id}) filter (where ${orders.status} <> 'Cancelled'), 0)::int`,
      totalSpent: sql<string>`coalesce(sum(${orders.totalAmount}) filter (where ${orders.status} <> 'Cancelled'), 0)::numeric(12,2)::text`,
    })
    .from(customers)
    .leftJoin(orders, eq(customers.id, orders.customerId))
    .where(whereClause)
    .groupBy(customers.id)
    .orderBy(asc(customers.fullName))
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

export async function getCustomerById(customerId: string) {
  const db = getDb();
  const [customer] = await db
    .select()
    .from(customers)
    .where(eq(customers.id, customerId))
    .limit(1);

  if (!customer) {
    throw new NotFoundError("Customer not found");
  }

  const orderHistory = await db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      status: orders.status,
      subtotal: orders.subtotal,
      discountAmount: orders.discountAmount,
      taxAmount: orders.taxAmount,
      totalAmount: orders.totalAmount,
      createdAt: orders.createdAt,
    })
    .from(orders)
    .where(eq(orders.customerId, customerId))
    .orderBy(desc(orders.createdAt));

  const [summary] = await db
    .select({
      totalOrders: sql<number>`count(*)::int`,
      completedOrders: sql<number>`count(*) filter (where ${orders.status} <> 'Cancelled')::int`,
      cancelledOrders: sql<number>`count(*) filter (where ${orders.status} = 'Cancelled')::int`,
      totalSpent: sql<string>`coalesce(sum(${orders.totalAmount}) filter (where ${orders.status} <> 'Cancelled'), 0)::numeric(12,2)::text`,
      averageOrderValue: sql<string>`coalesce(avg(${orders.totalAmount}) filter (where ${orders.status} <> 'Cancelled'), 0)::numeric(12,2)::text`,
    })
    .from(orders)
    .where(eq(orders.customerId, customerId));

  return {
    ...customer,
    summary,
    orderHistory,
  };
}

export async function createCustomer(
  input: {
    fullName: string;
    email: string;
    phone: string;
    address: string;
  },
  userId: string
) {
  const db = getDb();
  const [created] = await db
    .insert(customers)
    .values({
      fullName: input.fullName,
      email: input.email.toLowerCase(),
      phone: input.phone,
      address: input.address,
    })
    .returning();

  await recordActivity(db, {
    userId,
    action: "CUSTOMER_CREATED",
    entityType: "customer",
    entityId: created.id,
    details: { fullName: created.fullName, email: created.email },
  });

  return created;
}

export async function updateCustomer(
  customerId: string,
  input: {
    fullName?: string;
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
    .from(customers)
    .where(eq(customers.id, customerId))
    .limit(1);

  if (!existing) {
    throw new NotFoundError("Customer not found");
  }

  const updateValues: Partial<typeof customers.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (input.fullName !== undefined) updateValues.fullName = input.fullName;
  if (input.email !== undefined) updateValues.email = input.email.toLowerCase();
  if (input.phone !== undefined) updateValues.phone = input.phone;
  if (input.address !== undefined) updateValues.address = input.address;
  if (input.isArchived !== undefined) updateValues.isArchived = input.isArchived;

  const [updated] = await db
    .update(customers)
    .set(updateValues)
    .where(eq(customers.id, customerId))
    .returning();

  await recordActivity(db, {
    userId,
    action: "CUSTOMER_UPDATED",
    entityType: "customer",
    entityId: customerId,
    details: input,
  });

  return updated;
}

export async function deleteCustomer(customerId: string, userId: string) {
  const db = getDb();
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(customers)
      .where(eq(customers.id, customerId))
      .limit(1);

    if (!existing) {
      throw new NotFoundError("Customer not found");
    }

    const [hasOrder] = await tx
      .select({ id: orders.id })
      .from(orders)
      .where(and(eq(orders.customerId, customerId), ne(orders.status, "None")))
      .limit(1);

    if (hasOrder) {
      const [archived] = await tx
        .update(customers)
        .set({ isArchived: true, updatedAt: new Date() })
        .where(eq(customers.id, customerId))
        .returning();

      await recordActivity(tx, {
        userId,
        action: "CUSTOMER_ARCHIVED",
        entityType: "customer",
        entityId: customerId,
        details: { reason: "Retained due to historical order records" },
      });

      return { deleted: false, archived: true, customer: archived };
    }

    await tx.delete(customers).where(eq(customers.id, customerId));
    await recordActivity(tx, {
      userId,
      action: "CUSTOMER_DELETED",
      entityType: "customer",
      entityId: customerId,
      details: { fullName: existing.fullName, email: existing.email },
    });

    return { deleted: true, archived: false };
  });
}
