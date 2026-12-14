export * from "@shared/types";
import type { OrderStatus } from "@shared/types";

export interface CategoryDto {
  id: string;
  name: string;
  description: string;
  createdAt: string;
}

export interface SupplierDto {
  id: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  isArchived: boolean;
  productCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProductDto {
  id: string;
  name: string;
  sku: string;
  description: string;
  unitPrice: string;
  isActive: boolean;
  categoryId: string;
  categoryName: string;
  supplierId: string;
  supplierName: string;
  quantityAvailable: number;
  minimumStockLevel: number;
  isLowStock: boolean;
  stockStatus: "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";
  createdAt: string;
  updatedAt: string;
}

export interface InventoryItemDto {
  inventoryId: string;
  productId: string;
  productName: string;
  sku: string;
  unitPrice: string;
  categoryName: string;
  supplierName: string;
  quantityAvailable: number;
  minimumStockLevel: number;
  totalValue: string;
  isLowStock: boolean;
  updatedAt: string;
}

export interface StockMovementDto {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  movementType: string;
  quantity: number;
  previousQuantity: number;
  newQuantity: number;
  referenceId: string | null;
  reason: string;
  userId: string;
  userName: string;
  createdAt: string;
}

export interface CustomerDto {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  address: string;
  isArchived: boolean;
  registrationDate: string;
  updatedAt: string;
  orderCount?: number;
  totalSpent?: string;
}

export interface OrderSummaryDto {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  createdByName: string;
  status: OrderStatus;
  subtotal: string;
  discountAmount: string;
  taxAmount: string;
  totalAmount: string;
  stockDeducted: boolean;
  stockRestored: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface OrderDetailDto extends OrderSummaryDto {
  customerPhone: string;
  customerAddress: string;
  taxRate: string;
  notes: string;
  cancelledAt: string | null;
  items: Array<{
    id: string;
    productId: string;
    productName: string;
    sku: string;
    quantity: number;
    unitPrice: string;
    lineTotal: string;
  }>;
  movements: Array<{
    id: string;
    productId: string;
    productName: string;
    movementType: string;
    quantity: number;
    previousQuantity: number;
    newQuantity: number;
    reason: string;
    createdAt: string;
  }>;
}

export interface NotificationDto {
  id: string;
  userId: string | null;
  type: string;
  severity: "info" | "warning" | "critical" | "success";
  title: string;
  message: string;
  referenceType: string | null;
  referenceId: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface ActivityLogDto {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  details: Record<string, unknown> | null;
  ipAddress: string | null;
  userId: string | null;
  userName: string | null;
  userEmail: string | null;
  createdAt: string;
}

export interface SystemSettingsDto {
  id: number;
  companyName: string;
  currencyCode: string;
  defaultTaxRate: string;
  defaultLowStockThreshold: number;
  updatedAt: string;
}

export interface UserDto {
  id: string;
  fullName: string;
  email: string;
  roleId: string;
  roleName: string;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface ChatConversationDto {
  id: string;
  userId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessageDto {
  id: string;
  conversationId: string;
  role: "user" | "assistant" | "tool";
  content: string;
  toolCalls: Array<{
    tool: string;
    args: Record<string, unknown>;
    ok: boolean;
    summary: string;
  }> | null;
  createdAt: string;
}
