import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

// 1. Roles
export const roles = pgTable("roles", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: varchar("name", { length: 50 }).notNull().unique(),
  description: text("description").notNull().default(""),
  permissions: jsonb("permissions").$type<string[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// 2. Users
export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "restrict" }),
    fullName: varchar("full_name", { length: 120 }).notNull(),
    email: varchar("email", { length: 255 }).notNull().unique(),
    passwordHash: text("password_hash").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_users_role_id").on(t.roleId),
    index("idx_users_email").on(t.email),
  ]
);

// 3. Categories
export const categories = pgTable("categories", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: varchar("name", { length: 100 }).notNull().unique(),
  description: text("description").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// 4. Suppliers
export const suppliers = pgTable(
  "suppliers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 160 }).notNull(),
    email: varchar("email", { length: 255 }).notNull().unique(),
    phone: varchar("phone", { length: 40 }).notNull(),
    address: text("address").notNull(),
    isArchived: boolean("is_archived").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_suppliers_name").on(t.name),
    index("idx_suppliers_archived").on(t.isArchived),
  ]
);

// 5. Products
export const products = pgTable(
  "products",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 200 }).notNull(),
    sku: varchar("sku", { length: 80 }).notNull().unique(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "restrict" }),
    description: text("description").notNull().default(""),
    unitPrice: numeric("unit_price", { precision: 12, scale: 2 }).notNull(),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => suppliers.id, { onDelete: "restrict" }),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_products_category_id").on(t.categoryId),
    index("idx_products_supplier_id").on(t.supplierId),
    index("idx_products_name").on(t.name),
    check("chk_products_unit_price_non_negative", sql`${t.unitPrice} >= 0`),
  ]
);

// 6. Inventory (kept separate from product metadata)
export const inventory = pgTable(
  "inventory",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    productId: uuid("product_id")
      .notNull()
      .unique()
      .references(() => products.id, { onDelete: "cascade" }),
    quantityAvailable: integer("quantity_available").notNull().default(0),
    minimumStockLevel: integer("minimum_stock_level").notNull().default(10),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_inventory_quantity").on(t.quantityAvailable),
    check("chk_inventory_qty_non_negative", sql`${t.quantityAvailable} >= 0`),
    check("chk_inventory_min_stock_non_negative", sql`${t.minimumStockLevel} >= 0`),
  ]
);

// 7. Customers
export const customers = pgTable(
  "customers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    fullName: varchar("full_name", { length: 160 }).notNull(),
    email: varchar("email", { length: 255 }).notNull().unique(),
    phone: varchar("phone", { length: 40 }).notNull(),
    address: text("address").notNull(),
    isArchived: boolean("is_archived").notNull().default(false),
    registrationDate: timestamp("registration_date", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_customers_full_name").on(t.fullName),
    index("idx_customers_archived").on(t.isArchived),
  ]
);

// 8. Orders
export const orders = pgTable(
  "orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderNumber: varchar("order_number", { length: 40 }).notNull().unique(),
    idempotencyKey: varchar("idempotency_key", { length: 128 }).unique(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "restrict" }),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    status: varchar("status", { length: 20 }).notNull().default("Pending"),
    subtotal: numeric("subtotal", { precision: 12, scale: 2 }).notNull(),
    discountAmount: numeric("discount_amount", { precision: 12, scale: 2 })
      .notNull()
      .default("0.00"),
    taxRate: numeric("tax_rate", { precision: 5, scale: 4 })
      .notNull()
      .default("0.0000"),
    taxAmount: numeric("tax_amount", { precision: 12, scale: 2 })
      .notNull()
      .default("0.00"),
    totalAmount: numeric("total_amount", { precision: 12, scale: 2 }).notNull(),
    stockDeducted: boolean("stock_deducted").notNull().default(true),
    stockRestored: boolean("stock_restored").notNull().default(false),
    notes: text("notes").notNull().default(""),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_orders_customer_id").on(t.customerId),
    index("idx_orders_status").on(t.status),
    index("idx_orders_created_at").on(t.createdAt),
    check(
      "chk_orders_status",
      sql`${t.status} IN ('Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled')`
    ),
    check("chk_orders_subtotal_non_negative", sql`${t.subtotal} >= 0`),
    check("chk_orders_discount_non_negative", sql`${t.discountAmount} >= 0`),
    check("chk_orders_tax_rate_range", sql`${t.taxRate} >= 0 AND ${t.taxRate} <= 1`),
    check("chk_orders_tax_non_negative", sql`${t.taxAmount} >= 0`),
    check("chk_orders_total_non_negative", sql`${t.totalAmount} >= 0`),
  ]
);

// 9. Order_Details
export const orderDetails = pgTable(
  "order_details",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    quantity: integer("quantity").notNull(),
    unitPrice: numeric("unit_price", { precision: 12, scale: 2 }).notNull(),
    lineTotal: numeric("line_total", { precision: 12, scale: 2 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_order_details_order_id").on(t.orderId),
    index("idx_order_details_product_id").on(t.productId),
    uniqueIndex("uq_order_details_order_product").on(t.orderId, t.productId),
    check("chk_order_details_qty_positive", sql`${t.quantity} > 0`),
    check("chk_order_details_unit_price_non_negative", sql`${t.unitPrice} >= 0`),
    check("chk_order_details_line_total_non_negative", sql`${t.lineTotal} >= 0`),
  ]
);

// 10. Stock_Movements
export const stockMovements = pgTable(
  "stock_movements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    movementType: varchar("movement_type", { length: 30 }).notNull(),
    quantity: integer("quantity").notNull(),
    previousQuantity: integer("previous_quantity").notNull(),
    newQuantity: integer("new_quantity").notNull(),
    referenceId: uuid("reference_id"),
    reason: text("reason").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_stock_movements_product_id").on(t.productId),
    index("idx_stock_movements_reference_id").on(t.referenceId),
    index("idx_stock_movements_user_id").on(t.userId),
    index("idx_stock_movements_created_at").on(t.createdAt),
    check(
      "chk_stock_movements_type",
      sql`${t.movementType} IN ('INITIAL', 'RESTOCK', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'ORDER_DEDUCTION', 'ORDER_RESTORATION', 'RETURN')`
    ),
    check("chk_stock_movements_qty_positive", sql`${t.quantity} > 0`),
    check("chk_stock_movements_prev_non_negative", sql`${t.previousQuantity} >= 0`),
    check("chk_stock_movements_new_non_negative", sql`${t.newQuantity} >= 0`),
  ]
);

// 11. Notifications
export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    type: varchar("type", { length: 40 }).notNull(),
    severity: varchar("severity", { length: 20 }).notNull().default("info"),
    title: varchar("title", { length: 200 }).notNull(),
    message: text("message").notNull(),
    referenceType: varchar("reference_type", { length: 40 }),
    referenceId: uuid("reference_id"),
    isRead: boolean("is_read").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_notifications_user_id").on(t.userId),
    index("idx_notifications_is_read").on(t.isRead),
    index("idx_notifications_created_at").on(t.createdAt),
  ]
);

// 12. Activity_Logs
export const activityLogs = pgTable(
  "activity_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    action: varchar("action", { length: 80 }).notNull(),
    entityType: varchar("entity_type", { length: 50 }).notNull(),
    entityId: uuid("entity_id"),
    details: jsonb("details").$type<Record<string, unknown> | null>(),
    ipAddress: varchar("ip_address", { length: 64 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_activity_logs_user_id").on(t.userId),
    index("idx_activity_logs_entity_type").on(t.entityType),
    index("idx_activity_logs_created_at").on(t.createdAt),
  ]
);

// 13. Chat_Conversations
export const chatConversations = pgTable(
  "chat_conversations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: varchar("title", { length: 200 }).notNull().default("New Conversation"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_chat_conversations_user_id").on(t.userId),
    index("idx_chat_conversations_updated_at").on(t.updatedAt),
  ]
);

// 14. Chat_Messages
export const chatMessages = pgTable(
  "chat_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => chatConversations.id, { onDelete: "cascade" }),
    role: varchar("role", { length: 20 }).notNull(),
    content: text("content").notNull(),
    toolCalls: jsonb("tool_calls").$type<unknown[] | null>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_chat_messages_conversation_id").on(t.conversationId),
    index("idx_chat_messages_created_at").on(t.createdAt),
    check("chk_chat_messages_role", sql`${t.role} IN ('user', 'assistant', 'tool')`),
  ]
);

// Auxiliary operational tables for persistent configuration and serverless rate limiting
export const systemSettings = pgTable("system_settings", {
  id: integer("id").primaryKey().default(1),
  companyName: varchar("company_name", { length: 160 })
    .notNull()
    .default("OIMS Enterprise Operations"),
  currencyCode: varchar("currency_code", { length: 10 }).notNull().default("USD"),
  defaultTaxRate: numeric("default_tax_rate", { precision: 5, scale: 4 })
    .notNull()
    .default("0.0800"),
  defaultLowStockThreshold: integer("default_low_stock_threshold").notNull().default(10),
  updatedByUserId: uuid("updated_by_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const rateLimits = pgTable(
  "rate_limits",
  {
    key: varchar("key", { length: 255 }).primaryKey(),
    attempts: integer("attempts").notNull().default(1),
    windowStartedAt: timestamp("window_started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    blockedUntil: timestamp("blocked_until", { withTimezone: true }),
  },
  (t) => [index("idx_rate_limits_window").on(t.windowStartedAt)]
);
