import { apiClient } from "./apiClient";
import type {
  ActivityLogDto,
  ApiSuccessResponse,
  AuthUser,
  CategoryDto,
  ChatConversationDto,
  ChatMessageDto,
  CustomerDto,
  DashboardMetrics,
  InventoryItemDto,
  NotificationDto,
  OrderDetailDto,
  OrderStatus,
  OrderSummaryDto,
  ProductDto,
  StockMovementDto,
  SupplierDto,
  SystemSettingsDto,
  UserDto,
} from "@/types";

export const authApi = {
  login: async (payload: { email: string; password: string }) => {
    const { data } = await apiClient.post<
      ApiSuccessResponse<{ user: AuthUser; token: string }>
    >("/auth/login", payload);
    return data.data;
  },
  logout: async () => {
    await apiClient.post("/auth/logout");
  },
  me: async () => {
    const { data } = await apiClient.get<ApiSuccessResponse<{ user: AuthUser }>>(
      "/auth/me"
    );
    return data.data.user;
  },
  updateProfile: async (payload: {
    fullName: string;
    currentPassword?: string;
    newPassword?: string;
  }) => {
    const { data } = await apiClient.patch<ApiSuccessResponse<{ user: AuthUser }>>(
      "/auth/profile",
      payload
    );
    return data.data.user;
  },
};

export const dashboardApi = {
  getMetrics: async (params?: { startDate?: string; endDate?: string }) => {
    const { data } = await apiClient.get<ApiSuccessResponse<DashboardMetrics>>(
      "/dashboard",
      { params }
    );
    return data.data;
  },
  globalSearch: async (q: string) => {
    const { data } = await apiClient.get<
      ApiSuccessResponse<{
        products: Array<{ id: string; name: string; sku: string; unitPrice: string }>;
        orders: Array<{
          id: string;
          orderNumber: string;
          status: string;
          totalAmount: string;
        }>;
        customers: Array<{ id: string; fullName: string; email: string }>;
        suppliers: Array<{ id: string; name: string; email: string }>;
      }>
    >("/search", { params: { q } });
    return data.data;
  },
};

export const productsApi = {
  listCategories: async () => {
    const { data } = await apiClient.get<ApiSuccessResponse<CategoryDto[]>>(
      "/categories"
    );
    return data.data;
  },
  createCategory: async (payload: { name: string; description?: string }) => {
    const { data } = await apiClient.post<ApiSuccessResponse<CategoryDto>>(
      "/categories",
      payload
    );
    return data.data;
  },
  list: async (params: {
    page?: number;
    pageSize?: number;
    search?: string;
    categoryId?: string;
    supplierId?: string;
    lowStockOnly?: boolean;
    sortBy?: string;
    sortOrder?: "asc" | "desc";
  }) => {
    const { data } = await apiClient.get<ApiSuccessResponse<ProductDto[]>>(
      "/products",
      { params }
    );
    return { items: data.data, meta: data.meta! };
  },
  getById: async (id: string) => {
    const { data } = await apiClient.get<
      ApiSuccessResponse<ProductDto & { recentMovements: StockMovementDto[] }>
    >(`/products/${id}`);
    return data.data;
  },
  create: async (payload: {
    name: string;
    sku: string;
    categoryId: string;
    supplierId: string;
    description?: string;
    unitPrice: number;
    initialStock: number;
    minimumStockLevel: number;
  }) => {
    const { data } = await apiClient.post<ApiSuccessResponse<ProductDto>>(
      "/products",
      payload
    );
    return data.data;
  },
  update: async (id: string, payload: Record<string, unknown>) => {
    const { data } = await apiClient.patch<ApiSuccessResponse<ProductDto>>(
      `/products/${id}`,
      payload
    );
    return data.data;
  },
  remove: async (id: string) => {
    const { data } = await apiClient.delete<
      ApiSuccessResponse<{ deleted: boolean; archived: boolean }>
    >(`/products/${id}`);
    return data.data;
  },
};

export const inventoryApi = {
  list: async (params: {
    page?: number;
    pageSize?: number;
    search?: string;
    lowStockOnly?: boolean;
  }) => {
    const { data } = await apiClient.get<ApiSuccessResponse<InventoryItemDto[]>>(
      "/inventory",
      { params }
    );
    return { items: data.data, meta: data.meta! };
  },
  adjust: async (payload: {
    productId: string;
    movementType: "RESTOCK" | "ADJUSTMENT_IN" | "ADJUSTMENT_OUT" | "RETURN";
    quantity: number;
    reason: string;
    minimumStockLevel?: number;
  }) => {
    const { data } = await apiClient.post<ApiSuccessResponse<unknown>>(
      "/inventory/adjust",
      payload
    );
    return data.data;
  },
  movements: async (params: {
    page?: number;
    pageSize?: number;
    search?: string;
    movementType?: string;
  }) => {
    const { data } = await apiClient.get<ApiSuccessResponse<StockMovementDto[]>>(
      "/inventory/movements",
      { params }
    );
    return { items: data.data, meta: data.meta! };
  },
};

export const ordersApi = {
  list: async (params: {
    page?: number;
    pageSize?: number;
    search?: string;
    status?: string;
  }) => {
    const { data } = await apiClient.get<ApiSuccessResponse<OrderSummaryDto[]>>(
      "/orders",
      { params }
    );
    return { items: data.data, meta: data.meta! };
  },
  getById: async (id: string) => {
    const { data } = await apiClient.get<ApiSuccessResponse<OrderDetailDto>>(
      `/orders/${id}`
    );
    return data.data;
  },
  create: async (payload: {
    customerId: string;
    items: Array<{ productId: string; quantity: number }>;
    discountAmount: number;
    taxRate: number;
    notes?: string;
    idempotencyKey?: string;
  }) => {
    const { data } = await apiClient.post<ApiSuccessResponse<OrderDetailDto>>(
      "/orders",
      payload
    );
    return data.data;
  },
  updateStatus: async (id: string, status: OrderStatus, reason?: string) => {
    const { data } = await apiClient.patch<ApiSuccessResponse<OrderDetailDto>>(
      `/orders/${id}/status`,
      { status, reason }
    );
    return data.data;
  },
  cancel: async (id: string, reason?: string) => {
    const { data } = await apiClient.post<ApiSuccessResponse<OrderDetailDto>>(
      `/orders/${id}/cancel`,
      { reason }
    );
    return data.data;
  },
};

export const customersApi = {
  list: async (params: {
    page?: number;
    pageSize?: number;
    search?: string;
    includeArchived?: boolean;
  }) => {
    const { data } = await apiClient.get<ApiSuccessResponse<CustomerDto[]>>(
      "/customers",
      { params }
    );
    return { items: data.data, meta: data.meta! };
  },
  getById: async (id: string) => {
    const { data } = await apiClient.get<
      ApiSuccessResponse<
        CustomerDto & {
          summary: {
            totalOrders: number;
            completedOrders: number;
            cancelledOrders: number;
            totalSpent: string;
            averageOrderValue: string;
          };
          orderHistory: OrderSummaryDto[];
        }
      >
    >(`/customers/${id}`);
    return data.data;
  },
  create: async (payload: {
    fullName: string;
    email: string;
    phone: string;
    address: string;
  }) => {
    const { data } = await apiClient.post<ApiSuccessResponse<CustomerDto>>(
      "/customers",
      payload
    );
    return data.data;
  },
  update: async (id: string, payload: Record<string, unknown>) => {
    const { data } = await apiClient.patch<ApiSuccessResponse<CustomerDto>>(
      `/customers/${id}`,
      payload
    );
    return data.data;
  },
  remove: async (id: string) => {
    const { data } = await apiClient.delete<
      ApiSuccessResponse<{ deleted: boolean; archived: boolean }>
    >(`/customers/${id}`);
    return data.data;
  },
};

export const suppliersApi = {
  list: async (params: {
    page?: number;
    pageSize?: number;
    search?: string;
    includeArchived?: boolean;
  }) => {
    const { data } = await apiClient.get<ApiSuccessResponse<SupplierDto[]>>(
      "/suppliers",
      { params }
    );
    return { items: data.data, meta: data.meta! };
  },
  getById: async (id: string) => {
    const { data } = await apiClient.get<
      ApiSuccessResponse<
        SupplierDto & {
          suppliedProducts: Array<{
            id: string;
            name: string;
            sku: string;
            unitPrice: string;
            categoryName: string;
            quantityAvailable: number;
            minimumStockLevel: number;
          }>;
          inventoryHistory: StockMovementDto[];
        }
      >
    >(`/suppliers/${id}`);
    return data.data;
  },
  create: async (payload: {
    name: string;
    email: string;
    phone: string;
    address: string;
  }) => {
    const { data } = await apiClient.post<ApiSuccessResponse<SupplierDto>>(
      "/suppliers",
      payload
    );
    return data.data;
  },
  update: async (id: string, payload: Record<string, unknown>) => {
    const { data } = await apiClient.patch<ApiSuccessResponse<SupplierDto>>(
      `/suppliers/${id}`,
      payload
    );
    return data.data;
  },
  remove: async (id: string) => {
    const { data } = await apiClient.delete<
      ApiSuccessResponse<{ deleted: boolean; archived: boolean }>
    >(`/suppliers/${id}`);
    return data.data;
  },
};

export const reportsApi = {
  get: async (params: {
    type: string;
    startDate?: string;
    endDate?: string;
    search?: string;
    page?: number;
    pageSize?: number;
  }) => {
    const { data } = await apiClient.get<
      ApiSuccessResponse<{
        type: string;
        title: string;
        columns: Array<{ key: string; label: string }>;
        rows: Array<Record<string, unknown>>;
        summary: Record<string, string | number>;
        meta: { page: number; pageSize: number; total: number; totalPages: number };
      }>
    >("/reports", { params });
    return data.data;
  },
};

export const notificationsApi = {
  list: async () => {
    const { data } = await apiClient.get<
      ApiSuccessResponse<{ items: NotificationDto[]; unreadCount: number }>
    >("/notifications");
    return data.data;
  },
  markRead: async (id: string) => {
    await apiClient.patch(`/notifications/${id}/read`);
  },
  markAllRead: async () => {
    await apiClient.post("/notifications/read-all");
  },
  activityLogs: async (params: { page?: number; pageSize?: number }) => {
    const { data } = await apiClient.get<ApiSuccessResponse<ActivityLogDto[]>>(
      "/activity",
      { params }
    );
    return { items: data.data, meta: data.meta! };
  },
};

export const aiApi = {
  listConversations: async () => {
    const { data } = await apiClient.get<ApiSuccessResponse<ChatConversationDto[]>>(
      "/ai/conversations"
    );
    return data.data;
  },
  getConversation: async (id: string) => {
    const { data } = await apiClient.get<
      ApiSuccessResponse<{
        conversation: ChatConversationDto;
        messages: ChatMessageDto[];
      }>
    >(`/ai/conversations/${id}`);
    return data.data;
  },
  deleteConversation: async (id: string) => {
    await apiClient.delete(`/ai/conversations/${id}`);
  },
  chat: async (payload: { conversationId?: string; message: string }) => {
    const { data } = await apiClient.post<
      ApiSuccessResponse<{
        conversationId: string;
        message: ChatMessageDto;
        toolTraces: Array<{
          tool: string;
          args: Record<string, unknown>;
          ok: boolean;
          summary: string;
        }>;
      }>
    >("/ai/chat", payload);
    return data.data;
  },
};

export const usersApi = {
  list: async () => {
    const { data } = await apiClient.get<ApiSuccessResponse<UserDto[]>>("/users");
    return data.data;
  },
  listRoles: async () => {
    const { data } = await apiClient.get<
      ApiSuccessResponse<Array<{ id: string; name: string; description: string }>>
    >("/roles");
    return data.data;
  },
  create: async (payload: {
    fullName: string;
    email: string;
    password: string;
    roleName: string;
    isActive: boolean;
  }) => {
    const { data } = await apiClient.post<ApiSuccessResponse<UserDto>>(
      "/users",
      payload
    );
    return data.data;
  },
  update: async (id: string, payload: Record<string, unknown>) => {
    const { data } = await apiClient.patch<ApiSuccessResponse<UserDto>>(
      `/users/${id}`,
      payload
    );
    return data.data;
  },
};

export const settingsApi = {
  get: async () => {
    const { data } = await apiClient.get<ApiSuccessResponse<SystemSettingsDto>>(
      "/settings"
    );
    return data.data;
  },
  update: async (payload: {
    companyName: string;
    currencyCode: string;
    defaultTaxRate: number;
    defaultLowStockThreshold: number;
  }) => {
    const { data } = await apiClient.patch<ApiSuccessResponse<SystemSettingsDto>>(
      "/settings",
      payload
    );
    return data.data;
  },
};
