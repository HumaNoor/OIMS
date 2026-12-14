import { and, desc, eq, gte, lte, ne, sql } from "drizzle-orm";
import { getDb } from "../../../src/db/index.js";
import {
  activityLogs,
  categories,
  customers,
  inventory,
  orderDetails,
  orders,
  products,
  suppliers,
  users,
} from "../../../src/db/schema/index.js";
import type { DashboardMetrics, OrderStatus } from "../../../shared/types/index.js";

export async function getDashboardMetrics(params?: {
  startDate?: string;
  endDate?: string;
}): Promise<DashboardMetrics> {
  const db = getDb();

  const orderDateConditions = [];
  if (params?.startDate) {
    orderDateConditions.push(gte(orders.createdAt, new Date(params.startDate)));
  }
  if (params?.endDate) {
    const end = new Date(params.endDate);
    end.setHours(23, 59, 59, 999);
    orderDateConditions.push(lte(orders.createdAt, end));
  }
  const orderWhere =
    orderDateConditions.length > 0 ? and(...orderDateConditions) : undefined;

  const nonCancelledWhere = orderWhere
    ? and(orderWhere, ne(orders.status, "Cancelled"))
    : ne(orders.status, "Cancelled");

  const [
    [productCountRow],
    [orderStatsRow],
    [customerCountRow],
    [supplierCountRow],
    [inventoryStatsRow],
    monthlySalesRows,
    revenueTrendRows,
    statusDistRows,
    inventoryDistRows,
    topSellingRows,
    recentOrdersRows,
    recentActivitiesRows,
    lowStockAlertsRows,
  ] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(products)
      .where(eq(products.isActive, true)),
    db
      .select({
        totalOrders: sql<number>`count(*)::int`,
        pendingOrdersCount: sql<number>`count(*) filter (where ${orders.status} = 'Pending')::int`,
        totalRevenue: sql<string>`coalesce(sum(${orders.totalAmount}) filter (where ${orders.status} <> 'Cancelled'), 0)::numeric(12,2)::text`,
      })
      .from(orders)
      .where(orderWhere),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(customers)
      .where(eq(customers.isArchived, false)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(suppliers)
      .where(eq(suppliers.isArchived, false)),
    db
      .select({
        totalInventoryValue: sql<string>`coalesce(sum(${inventory.quantityAvailable} * ${products.unitPrice}), 0)::numeric(12,2)::text`,
        lowStockProductsCount: sql<number>`count(*) filter (where ${inventory.quantityAvailable} <= ${inventory.minimumStockLevel})::int`,
      })
      .from(inventory)
      .innerJoin(products, eq(inventory.productId, products.id))
      .where(eq(products.isActive, true)),
    db
      .select({
        month: sql<string>`to_char(date_trunc('month', ${orders.createdAt}), 'YYYY-MM')`,
        orders: sql<number>`count(*)::int`,
        revenue: sql<number>`coalesce(sum(${orders.totalAmount}), 0)::float8`,
      })
      .from(orders)
      .where(nonCancelledWhere)
      .groupBy(sql`date_trunc('month', ${orders.createdAt})`)
      .orderBy(sql`date_trunc('month', ${orders.createdAt}) ASC`)
      .limit(12),
    db
      .select({
        date: sql<string>`to_char(date_trunc('day', ${orders.createdAt}), 'YYYY-MM-DD')`,
        orders: sql<number>`count(*)::int`,
        revenue: sql<number>`coalesce(sum(${orders.totalAmount}), 0)::float8`,
      })
      .from(orders)
      .where(nonCancelledWhere)
      .groupBy(sql`date_trunc('day', ${orders.createdAt})`)
      .orderBy(sql`date_trunc('day', ${orders.createdAt}) ASC`)
      .limit(30),
    db
      .select({
        status: orders.status,
        count: sql<number>`count(*)::int`,
      })
      .from(orders)
      .where(orderWhere)
      .groupBy(orders.status),
    db
      .select({
        category: categories.name,
        totalUnits: sql<number>`coalesce(sum(${inventory.quantityAvailable}), 0)::int`,
        totalValue: sql<number>`coalesce(sum(${inventory.quantityAvailable} * ${products.unitPrice}), 0)::float8`,
      })
      .from(inventory)
      .innerJoin(products, eq(inventory.productId, products.id))
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .where(eq(products.isActive, true))
      .groupBy(categories.name)
      .orderBy(sql`coalesce(sum(${inventory.quantityAvailable} * ${products.unitPrice}), 0) DESC`),
    db
      .select({
        productId: products.id,
        name: products.name,
        sku: products.sku,
        unitsSold: sql<number>`coalesce(sum(${orderDetails.quantity}), 0)::int`,
        revenue: sql<number>`coalesce(sum(${orderDetails.lineTotal}), 0)::float8`,
      })
      .from(orderDetails)
      .innerJoin(orders, eq(orderDetails.orderId, orders.id))
      .innerJoin(products, eq(orderDetails.productId, products.id))
      .where(nonCancelledWhere)
      .groupBy(products.id, products.name, products.sku)
      .orderBy(sql`coalesce(sum(${orderDetails.quantity}), 0) DESC`)
      .limit(5),
    db
      .select({
        id: orders.id,
        orderNumber: orders.orderNumber,
        customerName: customers.fullName,
        status: orders.status,
        totalAmount: orders.totalAmount,
        createdAt: orders.createdAt,
      })
      .from(orders)
      .innerJoin(customers, eq(orders.customerId, customers.id))
      .where(orderWhere)
      .orderBy(desc(orders.createdAt))
      .limit(6),
    db
      .select({
        id: activityLogs.id,
        action: activityLogs.action,
        entityType: activityLogs.entityType,
        userName: users.fullName,
        details: activityLogs.details,
        createdAt: activityLogs.createdAt,
      })
      .from(activityLogs)
      .leftJoin(users, eq(activityLogs.userId, users.id))
      .orderBy(desc(activityLogs.createdAt))
      .limit(8),
    db
      .select({
        productId: products.id,
        name: products.name,
        sku: products.sku,
        quantityAvailable: inventory.quantityAvailable,
        minimumStockLevel: inventory.minimumStockLevel,
        supplierName: suppliers.name,
      })
      .from(inventory)
      .innerJoin(products, eq(inventory.productId, products.id))
      .innerJoin(suppliers, eq(products.supplierId, suppliers.id))
      .where(
        and(
          eq(products.isActive, true),
          lte(inventory.quantityAvailable, inventory.minimumStockLevel)
        )
      )
      .orderBy(sql`${inventory.quantityAvailable} ASC`)
      .limit(10),
  ]);

  return {
    totalProducts: productCountRow?.count ?? 0,
    totalOrders: orderStatsRow?.totalOrders ?? 0,
    totalCustomers: customerCountRow?.count ?? 0,
    totalSuppliers: supplierCountRow?.count ?? 0,
    totalRevenue: orderStatsRow?.totalRevenue ?? "0.00",
    totalInventoryValue: inventoryStatsRow?.totalInventoryValue ?? "0.00",
    lowStockProductsCount: inventoryStatsRow?.lowStockProductsCount ?? 0,
    pendingOrdersCount: orderStatsRow?.pendingOrdersCount ?? 0,
    monthlySales: monthlySalesRows.map((r) => ({
      month: r.month,
      orders: r.orders,
      revenue: Number(r.revenue.toFixed(2)),
    })),
    revenueTrends: revenueTrendRows.map((r) => ({
      date: r.date,
      orders: r.orders,
      revenue: Number(r.revenue.toFixed(2)),
    })),
    orderStatusDistribution: statusDistRows.map((r) => ({
      status: r.status as OrderStatus,
      count: r.count,
    })),
    inventoryDistribution: inventoryDistRows.map((r) => ({
      category: r.category,
      totalUnits: r.totalUnits,
      totalValue: Number(r.totalValue.toFixed(2)),
    })),
    topSellingProducts: topSellingRows.map((r) => ({
      ...r,
      revenue: Number(r.revenue.toFixed(2)),
    })),
    recentOrders: recentOrdersRows.map((r) => ({
      ...r,
      status: r.status as OrderStatus,
      createdAt: r.createdAt.toISOString(),
    })),
    recentActivities: recentActivitiesRows.map((r) => ({
      ...r,
      createdAt: r.createdAt.toISOString(),
    })),
    lowStockAlerts: lowStockAlertsRows,
  };
}
