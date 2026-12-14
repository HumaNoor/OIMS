import { and, asc, desc, eq, gte, ilike, lte, ne, or, sql } from "drizzle-orm";
import { getDb } from "../../../src/db/index.js";
import {
  categories,
  customers,
  inventory,
  orderDetails,
  orders,
  products,
  stockMovements,
  suppliers,
  users,
} from "../../../src/db/schema/index.js";
import type { PaginationMeta } from "../../../shared/types/index.js";

export type ReportType =
  | "daily-sales"
  | "monthly-sales"
  | "inventory-valuation"
  | "low-stock"
  | "customer-orders"
  | "best-selling"
  | "revenue-analysis"
  | "stock-movements";

export interface ReportResult {
  type: ReportType;
  title: string;
  columns: Array<{ key: string; label: string }>;
  rows: Array<Record<string, unknown>>;
  summary: Record<string, string | number>;
  meta: PaginationMeta;
}

export async function generateReport(params: {
  type: ReportType;
  startDate?: string;
  endDate?: string;
  search?: string;
  page: number;
  pageSize: number;
}): Promise<ReportResult> {
  const db = getDb();
  const dateConditions = [];
  if (params.startDate) {
    dateConditions.push(gte(orders.createdAt, new Date(params.startDate)));
  }
  if (params.endDate) {
    const end = new Date(params.endDate);
    end.setHours(23, 59, 59, 999);
    dateConditions.push(lte(orders.createdAt, end));
  }

  const paginate = <T extends Record<string, unknown>>(allRows: T[]) => {
    const total = allRows.length;
    const offset = (params.page - 1) * params.pageSize;
    return {
      rows: allRows.slice(offset, offset + params.pageSize),
      meta: {
        page: params.page,
        pageSize: params.pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / params.pageSize)),
      },
    };
  };

  const q = params.search?.trim().toLowerCase() ?? "";
  const filterBySearch = <T extends Record<string, unknown>>(rows: T[]) => {
    if (!q) return rows;
    return rows.filter((r) =>
      Object.values(r).some((v) => String(v ?? "").toLowerCase().includes(q))
    );
  };

  switch (params.type) {
    case "daily-sales": {
      const where = and(ne(orders.status, "Cancelled"), ...dateConditions);
      const raw = await db
        .select({
          period: sql<string>`to_char(date_trunc('day', ${orders.createdAt}), 'YYYY-MM-DD')`,
          orderCount: sql<number>`count(*)::int`,
          subtotal: sql<string>`coalesce(sum(${orders.subtotal}), 0)::numeric(12,2)::text`,
          discounts: sql<string>`coalesce(sum(${orders.discountAmount}), 0)::numeric(12,2)::text`,
          tax: sql<string>`coalesce(sum(${orders.taxAmount}), 0)::numeric(12,2)::text`,
          totalRevenue: sql<string>`coalesce(sum(${orders.totalAmount}), 0)::numeric(12,2)::text`,
        })
        .from(orders)
        .where(where)
        .groupBy(sql`date_trunc('day', ${orders.createdAt})`)
        .orderBy(sql`date_trunc('day', ${orders.createdAt}) DESC`);

      const filtered = filterBySearch(raw);
      const paged = paginate(filtered);
      const grandRevenue = filtered.reduce((s, r) => s + Number(r.totalRevenue), 0);
      const grandOrders = filtered.reduce((s, r) => s + r.orderCount, 0);

      return {
        type: params.type,
        title: "Daily Sales Report",
        columns: [
          { key: "period", label: "Date" },
          { key: "orderCount", label: "Orders" },
          { key: "subtotal", label: "Subtotal ($)" },
          { key: "discounts", label: "Discounts ($)" },
          { key: "tax", label: "Tax ($)" },
          { key: "totalRevenue", label: "Total Revenue ($)" },
        ],
        rows: paged.rows,
        summary: {
          totalDays: filtered.length,
          totalOrders: grandOrders,
          totalRevenue: grandRevenue.toFixed(2),
        },
        meta: paged.meta,
      };
    }

    case "monthly-sales": {
      const where = and(ne(orders.status, "Cancelled"), ...dateConditions);
      const raw = await db
        .select({
          period: sql<string>`to_char(date_trunc('month', ${orders.createdAt}), 'YYYY-MM')`,
          orderCount: sql<number>`count(*)::int`,
          subtotal: sql<string>`coalesce(sum(${orders.subtotal}), 0)::numeric(12,2)::text`,
          discounts: sql<string>`coalesce(sum(${orders.discountAmount}), 0)::numeric(12,2)::text`,
          tax: sql<string>`coalesce(sum(${orders.taxAmount}), 0)::numeric(12,2)::text`,
          totalRevenue: sql<string>`coalesce(sum(${orders.totalAmount}), 0)::numeric(12,2)::text`,
        })
        .from(orders)
        .where(where)
        .groupBy(sql`date_trunc('month', ${orders.createdAt})`)
        .orderBy(sql`date_trunc('month', ${orders.createdAt}) DESC`);

      const filtered = filterBySearch(raw);
      const paged = paginate(filtered);
      const grandRevenue = filtered.reduce((s, r) => s + Number(r.totalRevenue), 0);
      const grandOrders = filtered.reduce((s, r) => s + r.orderCount, 0);

      return {
        type: params.type,
        title: "Monthly Sales Report",
        columns: [
          { key: "period", label: "Month" },
          { key: "orderCount", label: "Orders" },
          { key: "subtotal", label: "Subtotal ($)" },
          { key: "discounts", label: "Discounts ($)" },
          { key: "tax", label: "Tax ($)" },
          { key: "totalRevenue", label: "Total Revenue ($)" },
        ],
        rows: paged.rows,
        summary: {
          totalMonths: filtered.length,
          totalOrders: grandOrders,
          totalRevenue: grandRevenue.toFixed(2),
        },
        meta: paged.meta,
      };
    }

    case "inventory-valuation": {
      const raw = await db
        .select({
          sku: products.sku,
          productName: products.name,
          category: categories.name,
          supplier: suppliers.name,
          quantityAvailable: inventory.quantityAvailable,
          unitPrice: products.unitPrice,
          valuation: sql<string>`(${inventory.quantityAvailable} * ${products.unitPrice})::numeric(12,2)::text`,
        })
        .from(inventory)
        .innerJoin(products, eq(inventory.productId, products.id))
        .innerJoin(categories, eq(products.categoryId, categories.id))
        .innerJoin(suppliers, eq(products.supplierId, suppliers.id))
        .where(eq(products.isActive, true))
        .orderBy(desc(sql`${inventory.quantityAvailable} * ${products.unitPrice}`));

      const filtered = filterBySearch(raw);
      const paged = paginate(filtered);
      const totalUnits = filtered.reduce((s, r) => s + r.quantityAvailable, 0);
      const totalValuation = filtered.reduce((s, r) => s + Number(r.valuation), 0);

      return {
        type: params.type,
        title: "Inventory Valuation Report",
        columns: [
          { key: "sku", label: "SKU" },
          { key: "productName", label: "Product Name" },
          { key: "category", label: "Category" },
          { key: "supplier", label: "Supplier" },
          { key: "quantityAvailable", label: "On Hand" },
          { key: "unitPrice", label: "Unit Price ($)" },
          { key: "valuation", label: "Total Value ($)" },
        ],
        rows: paged.rows,
        summary: {
          totalSkus: filtered.length,
          totalUnits,
          totalValuation: totalValuation.toFixed(2),
        },
        meta: paged.meta,
      };
    }

    case "low-stock": {
      const raw = await db
        .select({
          sku: products.sku,
          productName: products.name,
          category: categories.name,
          supplier: suppliers.name,
          supplierEmail: suppliers.email,
          quantityAvailable: inventory.quantityAvailable,
          minimumStockLevel: inventory.minimumStockLevel,
          deficit: sql<number>`GREATEST(${inventory.minimumStockLevel} - ${inventory.quantityAvailable}, 0)::int`,
        })
        .from(inventory)
        .innerJoin(products, eq(inventory.productId, products.id))
        .innerJoin(categories, eq(products.categoryId, categories.id))
        .innerJoin(suppliers, eq(products.supplierId, suppliers.id))
        .where(
          and(
            eq(products.isActive, true),
            lte(inventory.quantityAvailable, inventory.minimumStockLevel)
          )
        )
        .orderBy(asc(inventory.quantityAvailable));

      const filtered = filterBySearch(raw);
      const paged = paginate(filtered);

      return {
        type: params.type,
        title: "Low Stock Report",
        columns: [
          { key: "sku", label: "SKU" },
          { key: "productName", label: "Product Name" },
          { key: "category", label: "Category" },
          { key: "supplier", label: "Supplier" },
          { key: "supplierEmail", label: "Supplier Email" },
          { key: "quantityAvailable", label: "Available" },
          { key: "minimumStockLevel", label: "Min Threshold" },
          { key: "deficit", label: "Restock Needed" },
        ],
        rows: paged.rows,
        summary: {
          lowStockItems: filtered.length,
          outOfStockItems: filtered.filter((r) => r.quantityAvailable === 0).length,
        },
        meta: paged.meta,
      };
    }

    case "customer-orders": {
      const where = dateConditions.length > 0 ? and(...dateConditions) : undefined;
      const raw = await db
        .select({
          customerName: customers.fullName,
          email: customers.email,
          phone: customers.phone,
          totalOrders: sql<number>`count(${orders.id})::int`,
          activeOrders: sql<number>`count(${orders.id}) filter (where ${orders.status} <> 'Cancelled')::int`,
          cancelledOrders: sql<number>`count(${orders.id}) filter (where ${orders.status} = 'Cancelled')::int`,
          totalSpent: sql<string>`coalesce(sum(${orders.totalAmount}) filter (where ${orders.status} <> 'Cancelled'), 0)::numeric(12,2)::text`,
        })
        .from(customers)
        .leftJoin(orders, and(eq(customers.id, orders.customerId), where))
        .groupBy(customers.id)
        .orderBy(desc(sql`coalesce(sum(${orders.totalAmount}) filter (where ${orders.status} <> 'Cancelled'), 0)`));

      const filtered = filterBySearch(raw);
      const paged = paginate(filtered);
      const totalSpend = filtered.reduce((s, r) => s + Number(r.totalSpent), 0);

      return {
        type: params.type,
        title: "Customer Orders Report",
        columns: [
          { key: "customerName", label: "Customer" },
          { key: "email", label: "Email" },
          { key: "phone", label: "Phone" },
          { key: "totalOrders", label: "Total Orders" },
          { key: "activeOrders", label: "Valid Orders" },
          { key: "cancelledOrders", label: "Cancelled" },
          { key: "totalSpent", label: "Total Spent ($)" },
        ],
        rows: paged.rows,
        summary: {
          customersCount: filtered.length,
          totalCustomerSpend: totalSpend.toFixed(2),
        },
        meta: paged.meta,
      };
    }

    case "best-selling": {
      const where = and(ne(orders.status, "Cancelled"), ...dateConditions);
      const raw = await db
        .select({
          sku: products.sku,
          productName: products.name,
          category: categories.name,
          unitsSold: sql<number>`coalesce(sum(${orderDetails.quantity}), 0)::int`,
          orderCount: sql<number>`count(distinct ${orders.id})::int`,
          grossRevenue: sql<string>`coalesce(sum(${orderDetails.lineTotal}), 0)::numeric(12,2)::text`,
        })
        .from(orderDetails)
        .innerJoin(orders, eq(orderDetails.orderId, orders.id))
        .innerJoin(products, eq(orderDetails.productId, products.id))
        .innerJoin(categories, eq(products.categoryId, categories.id))
        .where(where)
        .groupBy(products.id, products.sku, products.name, categories.name)
        .orderBy(desc(sql`coalesce(sum(${orderDetails.quantity}), 0)`));

      const filtered = filterBySearch(raw);
      const paged = paginate(filtered);
      const totalUnits = filtered.reduce((s, r) => s + r.unitsSold, 0);
      const totalRev = filtered.reduce((s, r) => s + Number(r.grossRevenue), 0);

      return {
        type: params.type,
        title: "Best-Selling Products Report",
        columns: [
          { key: "sku", label: "SKU" },
          { key: "productName", label: "Product Name" },
          { key: "category", label: "Category" },
          { key: "unitsSold", label: "Units Sold" },
          { key: "orderCount", label: "Orders" },
          { key: "grossRevenue", label: "Product Revenue ($)" },
        ],
        rows: paged.rows,
        summary: {
          productsSold: filtered.length,
          totalUnitsSold: totalUnits,
          totalGrossRevenue: totalRev.toFixed(2),
        },
        meta: paged.meta,
      };
    }

    case "revenue-analysis": {
      const where = dateConditions.length > 0 ? and(...dateConditions) : undefined;
      const raw = await db
        .select({
          status: orders.status,
          orderCount: sql<number>`count(*)::int`,
          subtotal: sql<string>`coalesce(sum(${orders.subtotal}), 0)::numeric(12,2)::text`,
          discounts: sql<string>`coalesce(sum(${orders.discountAmount}), 0)::numeric(12,2)::text`,
          taxCollected: sql<string>`coalesce(sum(${orders.taxAmount}), 0)::numeric(12,2)::text`,
          totalAmount: sql<string>`coalesce(sum(${orders.totalAmount}), 0)::numeric(12,2)::text`,
        })
        .from(orders)
        .where(where)
        .groupBy(orders.status)
        .orderBy(desc(sql`coalesce(sum(${orders.totalAmount}), 0)`));

      const filtered = filterBySearch(raw);
      const paged = paginate(filtered);
      const recognizedRevenue = filtered
        .filter((r) => r.status !== "Cancelled")
        .reduce((s, r) => s + Number(r.totalAmount), 0);
      const cancelledValue = filtered
        .filter((r) => r.status === "Cancelled")
        .reduce((s, r) => s + Number(r.totalAmount), 0);

      return {
        type: params.type,
        title: "Revenue Analysis Report",
        columns: [
          { key: "status", label: "Order Status" },
          { key: "orderCount", label: "Orders" },
          { key: "subtotal", label: "Subtotal ($)" },
          { key: "discounts", label: "Discounts ($)" },
          { key: "taxCollected", label: "Tax ($)" },
          { key: "totalAmount", label: "Total ($)" },
        ],
        rows: paged.rows,
        summary: {
          recognizedRevenue: recognizedRevenue.toFixed(2),
          cancelledOrderValue: cancelledValue.toFixed(2),
        },
        meta: paged.meta,
      };
    }

    case "stock-movements": {
      const moveConditions = [];
      if (params.startDate) {
        moveConditions.push(
          gte(stockMovements.createdAt, new Date(params.startDate))
        );
      }
      if (params.endDate) {
        const end = new Date(params.endDate);
        end.setHours(23, 59, 59, 999);
        moveConditions.push(lte(stockMovements.createdAt, end));
      }
      if (params.search && params.search.trim()) {
        const sq = `%${params.search.trim()}%`;
        moveConditions.push(
          or(
            ilike(products.name, sq),
            ilike(products.sku, sq),
            ilike(stockMovements.reason, sq)
          )!
        );
      }

      const raw = await db
        .select({
          timestamp: sql<string>`to_char(${stockMovements.createdAt}, 'YYYY-MM-DD HH24:MI:SS')`,
          sku: products.sku,
          productName: products.name,
          movementType: stockMovements.movementType,
          quantity: stockMovements.quantity,
          previousQuantity: stockMovements.previousQuantity,
          newQuantity: stockMovements.newQuantity,
          reason: stockMovements.reason,
          performedBy: users.fullName,
        })
        .from(stockMovements)
        .innerJoin(products, eq(stockMovements.productId, products.id))
        .innerJoin(users, eq(stockMovements.userId, users.id))
        .where(moveConditions.length > 0 ? and(...moveConditions) : undefined)
        .orderBy(desc(stockMovements.createdAt))
        .limit(500);

      const paged = paginate(raw);

      return {
        type: params.type,
        title: "Stock Movement Report",
        columns: [
          { key: "timestamp", label: "Timestamp (UTC)" },
          { key: "sku", label: "SKU" },
          { key: "productName", label: "Product" },
          { key: "movementType", label: "Type" },
          { key: "quantity", label: "Qty" },
          { key: "previousQuantity", label: "Prev Qty" },
          { key: "newQuantity", label: "New Qty" },
          { key: "reason", label: "Reason" },
          { key: "performedBy", label: "User" },
        ],
        rows: paged.rows,
        summary: {
          movementsReturned: raw.length,
        },
        meta: paged.meta,
      };
    }
  }
}
