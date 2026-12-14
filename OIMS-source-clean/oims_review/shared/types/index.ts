export const ROLE_NAMES = {
  ADMIN: "Administrator",
  INVENTORY_MANAGER: "Inventory Manager",
  STAFF: "Staff Member",
} as const;

export type RoleName = (typeof ROLE_NAMES)[keyof typeof ROLE_NAMES];

export const PERMISSIONS = {
  DASHBOARD_VIEW: "dashboard:view",
  PRODUCTS_READ: "products:read",
  PRODUCTS_WRITE: "products:write",
  PRODUCTS_DELETE: "products:delete",
  INVENTORY_READ: "inventory:read",
  INVENTORY_ADJUST: "inventory:adjust",
  ORDERS_READ: "orders:read",
  ORDERS_CREATE: "orders:create",
  ORDERS_UPDATE_STATUS: "orders:update_status",
  ORDERS_CANCEL: "orders:cancel",
  CUSTOMERS_READ: "customers:read",
  CUSTOMERS_WRITE: "customers:write",
  CUSTOMERS_DELETE: "customers:delete",
  SUPPLIERS_READ: "suppliers:read",
  SUPPLIERS_WRITE: "suppliers:write",
  SUPPLIERS_DELETE: "suppliers:delete",
  REPORTS_VIEW: "reports:view",
  REPORTS_FINANCIAL: "reports:financial",
  NOTIFICATIONS_READ: "notifications:read",
  AI_USE: "ai:use",
  USERS_MANAGE: "users:manage",
  SETTINGS_MANAGE: "settings:manage",
  AUDIT_VIEW: "audit:view",
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ROLE_PERMISSIONS_MAP: Record<RoleName, Permission[]> = {
  [ROLE_NAMES.ADMIN]: Object.values(PERMISSIONS),
  [ROLE_NAMES.INVENTORY_MANAGER]: [
    PERMISSIONS.DASHBOARD_VIEW,
    PERMISSIONS.PRODUCTS_READ,
    PERMISSIONS.PRODUCTS_WRITE,
    PERMISSIONS.PRODUCTS_DELETE,
    PERMISSIONS.INVENTORY_READ,
    PERMISSIONS.INVENTORY_ADJUST,
    PERMISSIONS.ORDERS_READ,
    PERMISSIONS.ORDERS_CREATE,
    PERMISSIONS.ORDERS_UPDATE_STATUS,
    PERMISSIONS.ORDERS_CANCEL,
    PERMISSIONS.CUSTOMERS_READ,
    PERMISSIONS.SUPPLIERS_READ,
    PERMISSIONS.SUPPLIERS_WRITE,
    PERMISSIONS.SUPPLIERS_DELETE,
    PERMISSIONS.REPORTS_VIEW,
    PERMISSIONS.REPORTS_FINANCIAL,
    PERMISSIONS.NOTIFICATIONS_READ,
    PERMISSIONS.AI_USE,
    PERMISSIONS.AUDIT_VIEW,
  ],
  [ROLE_NAMES.STAFF]: [
    PERMISSIONS.DASHBOARD_VIEW,
    PERMISSIONS.PRODUCTS_READ,
    PERMISSIONS.INVENTORY_READ,
    PERMISSIONS.ORDERS_READ,
    PERMISSIONS.ORDERS_CREATE,
    PERMISSIONS.CUSTOMERS_READ,
    PERMISSIONS.CUSTOMERS_WRITE,
    PERMISSIONS.NOTIFICATIONS_READ,
    PERMISSIONS.AI_USE,
  ],
};

export const ORDER_STATUSES = [
  "Pending",
  "Processing",
  "Shipped",
  "Delivered",
  "Cancelled",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ALLOWED_ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  Pending: ["Processing", "Shipped", "Cancelled"],
  Processing: ["Shipped", "Cancelled"],
  Shipped: ["Delivered"],
  Delivered: [],
  Cancelled: [],
};

export const MOVEMENT_TYPES = [
  "INITIAL",
  "RESTOCK",
  "ADJUSTMENT_IN",
  "ADJUSTMENT_OUT",
  "ORDER_DEDUCTION",
  "ORDER_RESTORATION",
  "RETURN",
] as const;

export type MovementType = (typeof MOVEMENT_TYPES)[number];

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  roleId: string;
  roleName: RoleName;
  permissions: Permission[];
  isActive: boolean;
  lastLoginAt: string | null;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta?: PaginationMeta;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface DashboardMetrics {
  totalProducts: number;
  totalOrders: number;
  totalCustomers: number;
  totalSuppliers: number;
  totalRevenue: string;
  totalInventoryValue: string;
  lowStockProductsCount: number;
  pendingOrdersCount: number;
  monthlySales: Array<{
    month: string;
    orders: number;
    revenue: number;
  }>;
  revenueTrends: Array<{
    date: string;
    revenue: number;
    orders: number;
  }>;
  orderStatusDistribution: Array<{
    status: OrderStatus;
    count: number;
  }>;
  inventoryDistribution: Array<{
    category: string;
    totalUnits: number;
    totalValue: number;
  }>;
  topSellingProducts: Array<{
    productId: string;
    name: string;
    sku: string;
    unitsSold: number;
    revenue: number;
  }>;
  recentOrders: Array<{
    id: string;
    orderNumber: string;
    customerName: string;
    status: OrderStatus;
    totalAmount: string;
    createdAt: string;
  }>;
  recentActivities: Array<{
    id: string;
    action: string;
    entityType: string;
    userName: string | null;
    details: Record<string, unknown> | null;
    createdAt: string;
  }>;
  lowStockAlerts: Array<{
    productId: string;
    name: string;
    sku: string;
    quantityAvailable: number;
    minimumStockLevel: number;
    supplierName: string;
  }>;
}
