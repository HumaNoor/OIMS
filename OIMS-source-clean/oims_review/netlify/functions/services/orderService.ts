import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, gte, ilike, inArray, lte, or, sql } from "drizzle-orm";
import { getDb } from "../../../src/db/index.js";
import {
  customers,
  inventory,
  orderDetails,
  orders,
  products,
  stockMovements,
  users,
} from "../../../src/db/schema/index.js";
import {
  ALLOWED_ORDER_TRANSITIONS,
  type OrderStatus,
  type PaginationMeta,
} from "../../../shared/types/index.js";
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from "../utils/errors.js";
import { calculateOrderAmounts, fromCents, toCents } from "../utils/money.js";
import { createNotification, recordActivity } from "./auditService.js";

function generateOrderNumber(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  const suffix = randomBytes(3).toString("hex").toUpperCase();
  return `ORD-${y}${m}${d}-${suffix}`;
}

export async function createOrder(
  input: {
    customerId: string;
    items: Array<{ productId: string; quantity: number }>;
    discountAmount: number;
    taxRate: number;
    notes?: string;
    idempotencyKey?: string;
  },
  userId: string
) {
  const db = getDb();

  // Check idempotency key prior to transaction
  if (input.idempotencyKey) {
    const [existingOrder] = await db
      .select()
      .from(orders)
      .where(eq(orders.idempotencyKey, input.idempotencyKey))
      .limit(1);

    if (existingOrder) {
      return {
        order: await getOrderById(existingOrder.id),
        idempotentReplay: true,
      };
    }
  }

  // Merge duplicate productIds deterministically if submitted in one order
  const qtyByProduct = new Map<string, number>();
  for (const item of input.items) {
    qtyByProduct.set(
      item.productId,
      (qtyByProduct.get(item.productId) ?? 0) + item.quantity
    );
  }
  const sortedProductIds = Array.from(qtyByProduct.keys()).sort();

  const createdOrderId = await db.transaction(async (tx) => {
    // Re-check idempotency inside transaction to race-guard concurrent duplicates
    if (input.idempotencyKey) {
      const [existingInTx] = await tx
        .select({ id: orders.id })
        .from(orders)
        .where(eq(orders.idempotencyKey, input.idempotencyKey))
        .limit(1);
      if (existingInTx) {
        return existingInTx.id;
      }
    }

    // 1. Validate customer
    const [customer] = await tx
      .select()
      .from(customers)
      .where(eq(customers.id, input.customerId))
      .limit(1);

    if (!customer || customer.isArchived) {
      throw new NotFoundError("Customer not found or archived");
    }

    // 2. Lock inventory rows in deterministic product_id ASC order to prevent deadlocks
    const lockedInventory = await tx
      .select({
        id: inventory.id,
        productId: inventory.productId,
        quantityAvailable: inventory.quantityAvailable,
        minimumStockLevel: inventory.minimumStockLevel,
      })
      .from(inventory)
      .where(inArray(inventory.productId, sortedProductIds))
      .orderBy(asc(inventory.productId))
      .for("update");

    // 3. Fetch product pricing & active status
    const productRows = await tx
      .select({
        id: products.id,
        name: products.name,
        sku: products.sku,
        unitPrice: products.unitPrice,
        isActive: products.isActive,
      })
      .from(products)
      .where(inArray(products.id, sortedProductIds));

    const invMap = new Map(lockedInventory.map((r) => [r.productId, r]));
    const prodMap = new Map(productRows.map((p) => [p.id, p]));

    const lineItems: Array<{
      productId: string;
      productName: string;
      sku: string;
      quantity: number;
      unitPriceStr: string;
      lineTotalCents: number;
      lineTotalStr: string;
      invId: string;
      prevQty: number;
      newQty: number;
      minLevel: number;
    }> = [];

    for (const productId of sortedProductIds) {
      const requestedQty = qtyByProduct.get(productId)!;
      const product = prodMap.get(productId);
      const inv = invMap.get(productId);

      if (!product || !product.isActive) {
        throw new NotFoundError(`Product ${productId} is unavailable or inactive`);
      }
      if (!inv) {
        throw new NotFoundError(`Inventory record missing for product ${product.name}`);
      }
      if (inv.quantityAvailable < requestedQty) {
        throw new ConflictError(
          `Insufficient stock for ${product.name} (${product.sku}): available ${inv.quantityAvailable}, requested ${requestedQty}`
        );
      }

      const unitPriceCents = toCents(product.unitPrice);
      const lineTotalCents = unitPriceCents * requestedQty;

      lineItems.push({
        productId,
        productName: product.name,
        sku: product.sku,
        quantity: requestedQty,
        unitPriceStr: fromCents(unitPriceCents),
        lineTotalCents,
        lineTotalStr: fromCents(lineTotalCents),
        invId: inv.id,
        prevQty: inv.quantityAvailable,
        newQty: inv.quantityAvailable - requestedQty,
        minLevel: inv.minimumStockLevel,
      });
    }

    // 4. Server-side monetary calculations
    let amounts;
    try {
      amounts = calculateOrderAmounts({
        lineTotalsCents: lineItems.map((l) => l.lineTotalCents),
        discountAmount: input.discountAmount,
        taxRate: input.taxRate,
      });
    } catch (e) {
      throw new ValidationError(
        e instanceof Error ? e.message : "Invalid discount or tax amount"
      );
    }

    const orderNumber = generateOrderNumber();

    // 5. Create order header
    const [order] = await tx
      .insert(orders)
      .values({
        orderNumber,
        idempotencyKey: input.idempotencyKey ?? null,
        customerId: customer.id,
        createdByUserId: userId,
        status: "Pending",
        subtotal: fromCents(amounts.subtotalCents),
        discountAmount: fromCents(amounts.discountCents),
        taxRate: input.taxRate.toFixed(4),
        taxAmount: fromCents(amounts.taxCents),
        totalAmount: fromCents(amounts.totalCents),
        stockDeducted: true,
        stockRestored: false,
        notes: input.notes ?? "",
      })
      .returning();

    // 6. Create order details, deduct stock atomically, and log stock movements
    for (const item of lineItems) {
      await tx.insert(orderDetails).values({
        orderId: order.id,
        productId: item.productId,
        quantity: item.quantity,
        unitPrice: item.unitPriceStr,
        lineTotal: item.lineTotalStr,
      });

      const updatedInv = await tx
        .update(inventory)
        .set({
          quantityAvailable: sql`${inventory.quantityAvailable} - ${item.quantity}`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(inventory.id, item.invId),
            gte(inventory.quantityAvailable, item.quantity)
          )
        )
        .returning({ id: inventory.id });

      if (updatedInv.length === 0) {
        throw new ConflictError(
          `Concurrent stock depletion detected for ${item.productName}`
        );
      }

      await tx.insert(stockMovements).values({
        productId: item.productId,
        movementType: "ORDER_DEDUCTION",
        quantity: item.quantity,
        previousQuantity: item.prevQty,
        newQuantity: item.newQty,
        referenceId: order.id,
        reason: `Stock deducted for order ${orderNumber}`,
        userId,
      });

      if (item.newQty <= item.minLevel) {
        await createNotification(tx, {
          type: "LOW_STOCK",
          severity: item.newQty === 0 ? "critical" : "warning",
          title: `Low Stock Alert: ${item.productName}`,
          message: `Order ${orderNumber} reduced ${item.productName} (${item.sku}) to ${item.newQty} units (min: ${item.minLevel}).`,
          referenceType: "product",
          referenceId: item.productId,
        });
      }
    }

    await createNotification(tx, {
      type: "ORDER_CREATED",
      severity: "info",
      title: `New Order ${orderNumber}`,
      message: `Order ${orderNumber} created for ${customer.fullName} totaling $${order.totalAmount}.`,
      referenceType: "order",
      referenceId: order.id,
    });

    await recordActivity(tx, {
      userId,
      action: "ORDER_CREATED",
      entityType: "order",
      entityId: order.id,
      details: {
        orderNumber,
        customerId: customer.id,
        totalAmount: order.totalAmount,
        itemCount: lineItems.length,
      },
    });

    return order.id;
  });

  return {
    order: await getOrderById(createdOrderId),
    idempotentReplay: false,
  };
}

export async function listOrders(params: {
  page: number;
  pageSize: number;
  search?: string;
  status?: OrderStatus;
  customerId?: string;
  startDate?: string;
  endDate?: string;
}) {
  const db = getDb();
  const conditions = [];

  if (params.status) {
    conditions.push(eq(orders.status, params.status));
  }
  if (params.customerId) {
    conditions.push(eq(orders.customerId, params.customerId));
  }
  if (params.startDate) {
    conditions.push(gte(orders.createdAt, new Date(params.startDate)));
  }
  if (params.endDate) {
    const end = new Date(params.endDate);
    end.setHours(23, 59, 59, 999);
    conditions.push(lte(orders.createdAt, end));
  }
  if (params.search && params.search.trim()) {
    const q = `%${params.search.trim()}%`;
    conditions.push(
      or(
        ilike(orders.orderNumber, q),
        ilike(customers.fullName, q),
        ilike(customers.email, q)
      )!
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(orders)
    .innerJoin(customers, eq(orders.customerId, customers.id))
    .where(whereClause);

  const rows = await db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      customerId: orders.customerId,
      customerName: customers.fullName,
      customerEmail: customers.email,
      createdByName: users.fullName,
      status: orders.status,
      subtotal: orders.subtotal,
      discountAmount: orders.discountAmount,
      taxAmount: orders.taxAmount,
      totalAmount: orders.totalAmount,
      stockDeducted: orders.stockDeducted,
      stockRestored: orders.stockRestored,
      createdAt: orders.createdAt,
      updatedAt: orders.updatedAt,
    })
    .from(orders)
    .innerJoin(customers, eq(orders.customerId, customers.id))
    .innerJoin(users, eq(orders.createdByUserId, users.id))
    .where(whereClause)
    .orderBy(desc(orders.createdAt))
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

export async function getOrderById(orderId: string) {
  const db = getDb();

  const [order] = await db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      idempotencyKey: orders.idempotencyKey,
      customerId: orders.customerId,
      customerName: customers.fullName,
      customerEmail: customers.email,
      customerPhone: customers.phone,
      customerAddress: customers.address,
      createdByUserId: orders.createdByUserId,
      createdByName: users.fullName,
      status: orders.status,
      subtotal: orders.subtotal,
      discountAmount: orders.discountAmount,
      taxRate: orders.taxRate,
      taxAmount: orders.taxAmount,
      totalAmount: orders.totalAmount,
      stockDeducted: orders.stockDeducted,
      stockRestored: orders.stockRestored,
      notes: orders.notes,
      cancelledAt: orders.cancelledAt,
      createdAt: orders.createdAt,
      updatedAt: orders.updatedAt,
    })
    .from(orders)
    .innerJoin(customers, eq(orders.customerId, customers.id))
    .innerJoin(users, eq(orders.createdByUserId, users.id))
    .where(eq(orders.id, orderId))
    .limit(1);

  if (!order) {
    throw new NotFoundError("Order not found");
  }

  const items = await db
    .select({
      id: orderDetails.id,
      productId: orderDetails.productId,
      productName: products.name,
      sku: products.sku,
      quantity: orderDetails.quantity,
      unitPrice: orderDetails.unitPrice,
      lineTotal: orderDetails.lineTotal,
    })
    .from(orderDetails)
    .innerJoin(products, eq(orderDetails.productId, products.id))
    .where(eq(orderDetails.orderId, orderId))
    .orderBy(asc(products.name));

  const movements = await db
    .select({
      id: stockMovements.id,
      productId: stockMovements.productId,
      productName: products.name,
      movementType: stockMovements.movementType,
      quantity: stockMovements.quantity,
      previousQuantity: stockMovements.previousQuantity,
      newQuantity: stockMovements.newQuantity,
      reason: stockMovements.reason,
      createdAt: stockMovements.createdAt,
    })
    .from(stockMovements)
    .innerJoin(products, eq(stockMovements.productId, products.id))
    .where(eq(stockMovements.referenceId, orderId))
    .orderBy(desc(stockMovements.createdAt));

  return {
    ...order,
    items,
    movements,
  };
}

export async function updateOrderStatus(
  orderId: string,
  nextStatus: OrderStatus,
  userId: string,
  reason?: string
) {
  const db = getDb();

  await db.transaction(async (tx) => {
    const lockedOrders = await tx
      .select()
      .from(orders)
      .where(eq(orders.id, orderId))
      .for("update");

    const order = lockedOrders[0];
    if (!order) {
      throw new NotFoundError("Order not found");
    }

    const currentStatus = order.status as OrderStatus;
    if (currentStatus === nextStatus) {
      throw new ConflictError(`Order is already in '${nextStatus}' status`);
    }

    const allowed = ALLOWED_ORDER_TRANSITIONS[currentStatus] ?? [];
    if (!allowed.includes(nextStatus)) {
      throw new ValidationError(
        `Invalid order status transition from '${currentStatus}' to '${nextStatus}'`
      );
    }

    if (nextStatus === "Cancelled") {
      // Restore stock ONLY if deducted and not already restored
      if (order.stockDeducted && !order.stockRestored) {
        const details = await tx
          .select()
          .from(orderDetails)
          .where(eq(orderDetails.orderId, order.id))
          .orderBy(asc(orderDetails.productId));

        const productIds = details.map((d) => d.productId);
        if (productIds.length > 0) {
          const lockedInventory = await tx
            .select()
            .from(inventory)
            .where(inArray(inventory.productId, productIds))
            .orderBy(asc(inventory.productId))
            .for("update");

          const invMap = new Map(lockedInventory.map((i) => [i.productId, i]));

          for (const detail of details) {
            const inv = invMap.get(detail.productId);
            if (!inv) continue;

            const prevQty = inv.quantityAvailable;
            const newQty = prevQty + detail.quantity;

            await tx
              .update(inventory)
              .set({
                quantityAvailable: newQty,
                updatedAt: new Date(),
              })
              .where(eq(inventory.id, inv.id));

            await tx.insert(stockMovements).values({
              productId: detail.productId,
              movementType: "ORDER_RESTORATION",
              quantity: detail.quantity,
              previousQuantity: prevQty,
              newQuantity: newQty,
              referenceId: order.id,
              reason:
                reason?.trim() ||
                `Stock restored upon cancellation of order ${order.orderNumber}`,
              userId,
            });
          }
        }
      }

      await tx
        .update(orders)
        .set({
          status: "Cancelled",
          stockRestored: order.stockDeducted ? true : order.stockRestored,
          cancelledAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(orders.id, order.id));

      await createNotification(tx, {
        type: "ORDER_STATUS",
        severity: "warning",
        title: `Order Cancelled: ${order.orderNumber}`,
        message: `Order ${order.orderNumber} was cancelled and inventory stock was restored.`,
        referenceType: "order",
        referenceId: order.id,
      });

      await recordActivity(tx, {
        userId,
        action: "ORDER_CANCELLED",
        entityType: "order",
        entityId: order.id,
        details: {
          orderNumber: order.orderNumber,
          previousStatus: currentStatus,
          reason: reason ?? "Order cancelled",
        },
      });
      return;
    }

    await tx
      .update(orders)
      .set({
        status: nextStatus,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, order.id));

    await createNotification(tx, {
      type: "ORDER_STATUS",
      severity: nextStatus === "Delivered" ? "success" : "info",
      title: `Order ${order.orderNumber} ${nextStatus}`,
      message: `Order ${order.orderNumber} status updated from ${currentStatus} to ${nextStatus}.`,
      referenceType: "order",
      referenceId: order.id,
    });

    await recordActivity(tx, {
      userId,
      action: "ORDER_STATUS_UPDATED",
      entityType: "order",
      entityId: order.id,
      details: {
        orderNumber: order.orderNumber,
        previousStatus: currentStatus,
        newStatus: nextStatus,
      },
    });
  });

  return getOrderById(orderId);
}
