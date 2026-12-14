import { z } from "zod";
import { ORDER_STATUSES, ROLE_NAMES } from "../types/index.js";

export const uuidSchema = z.string().uuid("Invalid UUID format");

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(150).optional().default(""),
  sortBy: z.string().trim().max(50).optional(),
  sortOrder: z.enum(["asc", "desc"]).optional().default("desc"),
});

// Auth schemas
export const loginSchema = z.object({
  email: z.string().trim().email("Valid email is required").toLowerCase(),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  currentPassword: z.string().optional(),
  newPassword: z
    .string()
    .min(8, "New password must be at least 8 characters")
    .max(128)
    .optional(),
});

// User Management (Admin only)
export const createUserSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required").max(120),
  email: z.string().trim().email("Valid email is required").toLowerCase(),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128)
    .regex(/[A-Z]/, "Password must include at least one uppercase letter")
    .regex(/[0-9]/, "Password must include at least one number"),
  roleName: z.enum([
    ROLE_NAMES.ADMIN,
    ROLE_NAMES.INVENTORY_MANAGER,
    ROLE_NAMES.STAFF,
  ]),
  isActive: z.boolean().optional().default(true),
});

export const updateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  roleName: z
    .enum([ROLE_NAMES.ADMIN, ROLE_NAMES.INVENTORY_MANAGER, ROLE_NAMES.STAFF])
    .optional(),
  isActive: z.boolean().optional(),
  password: z
    .string()
    .min(8)
    .max(128)
    .regex(/[A-Z]/, "Password must include at least one uppercase letter")
    .regex(/[0-9]/, "Password must include at least one number")
    .optional(),
});

// Categories
export const createCategorySchema = z.object({
  name: z.string().trim().min(2, "Category name is required").max(100),
  description: z.string().trim().max(500).optional().default(""),
});

// Suppliers
export const createSupplierSchema = z.object({
  name: z.string().trim().min(2, "Supplier name is required").max(160),
  email: z.string().trim().email("Valid email is required").toLowerCase(),
  phone: z.string().trim().min(5, "Phone number is required").max(40),
  address: z.string().trim().min(3, "Address is required").max(500),
});

export const updateSupplierSchema = createSupplierSchema.partial().extend({
  isArchived: z.boolean().optional(),
});

// Customers
export const createCustomerSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required").max(160),
  email: z.string().trim().email("Valid email is required").toLowerCase(),
  phone: z.string().trim().min(5, "Phone number is required").max(40),
  address: z.string().trim().min(3, "Address is required").max(500),
});

export const updateCustomerSchema = createCustomerSchema.partial().extend({
  isArchived: z.boolean().optional(),
});

// Products
export const createProductSchema = z.object({
  name: z.string().trim().min(2, "Product name is required").max(200),
  sku: z
    .string()
    .trim()
    .min(2, "SKU is required")
    .max(80)
    .regex(/^[A-Za-z0-9._-]+$/, "SKU may contain letters, numbers, ., _, -"),
  categoryId: uuidSchema,
  supplierId: uuidSchema,
  description: z.string().trim().max(2000).optional().default(""),
  unitPrice: z.coerce
    .number()
    .finite()
    .min(0.01, "Unit price must be greater than 0")
    .max(9999999.99),
  initialStock: z.coerce.number().int().min(0).max(1000000).default(0),
  minimumStockLevel: z.coerce.number().int().min(0).max(1000000).default(10),
});

export const updateProductSchema = z.object({
  name: z.string().trim().min(2).max(200).optional(),
  sku: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[A-Za-z0-9._-]+$/)
    .optional(),
  categoryId: uuidSchema.optional(),
  supplierId: uuidSchema.optional(),
  description: z.string().trim().max(2000).optional(),
  unitPrice: z.coerce.number().finite().min(0.01).max(9999999.99).optional(),
  minimumStockLevel: z.coerce.number().int().min(0).max(1000000).optional(),
  isActive: z.boolean().optional(),
});

// Inventory adjustment
export const adjustInventorySchema = z.object({
  productId: uuidSchema,
  movementType: z.enum(["RESTOCK", "ADJUSTMENT_IN", "ADJUSTMENT_OUT", "RETURN"]),
  quantity: z.coerce.number().int().min(1, "Quantity must be at least 1").max(1000000),
  reason: z.string().trim().min(3, "Reason is required").max(500),
  minimumStockLevel: z.coerce.number().int().min(0).max(1000000).optional(),
});

// Orders
export const orderItemInputSchema = z.object({
  productId: uuidSchema,
  quantity: z.coerce.number().int().min(1, "Quantity must be at least 1").max(100000),
});

export const createOrderSchema = z.object({
  customerId: uuidSchema,
  items: z
    .array(orderItemInputSchema)
    .min(1, "At least one product item is required")
    .max(100),
  discountAmount: z.coerce.number().finite().min(0).max(9999999.99).default(0),
  taxRate: z.coerce.number().finite().min(0).max(1).default(0),
  notes: z.string().trim().max(1000).optional().default(""),
  idempotencyKey: z.string().trim().min(8).max(128).optional(),
});

export const updateOrderStatusSchema = z.object({
  status: z.enum(ORDER_STATUSES),
  reason: z.string().trim().max(500).optional(),
});

// AI Assistant
export const aiChatRequestSchema = z.object({
  conversationId: uuidSchema.optional(),
  message: z.string().trim().min(1, "Message is required").max(4000),
});

// Reports
export const reportQuerySchema = z.object({
  type: z.enum([
    "daily-sales",
    "monthly-sales",
    "inventory-valuation",
    "low-stock",
    "customer-orders",
    "best-selling",
    "revenue-analysis",
    "stock-movements",
  ]),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  search: z.string().trim().max(150).optional().default(""),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(1000).default(25),
});

// Settings
export const updateSettingsSchema = z.object({
  companyName: z.string().trim().min(2).max(160),
  currencyCode: z.string().trim().min(3).max(10),
  defaultTaxRate: z.coerce.number().finite().min(0).max(1),
  defaultLowStockThreshold: z.coerce.number().int().min(0).max(100000),
});
