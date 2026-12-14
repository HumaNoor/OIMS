import { useState, type ReactNode } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart3,
  Bell,
  Bot,
  Boxes,
  Building2,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Search,
  Settings,
  ShieldCheck,
  Users,
  UserCog,
  X,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { dashboardApi, notificationsApi } from "@/services/endpoints";
import { PERMISSIONS, type Permission } from "@/types";
import { FloatingAiAssistant } from "@/components/ai/FloatingAiAssistant";

interface NavItem {
  label: string;
  to: string;
  icon: typeof LayoutDashboard;
  permission?: Permission;
}

const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", to: "/", icon: LayoutDashboard, permission: PERMISSIONS.DASHBOARD_VIEW },
  { label: "Products", to: "/products", icon: Package, permission: PERMISSIONS.PRODUCTS_READ },
  { label: "Inventory", to: "/inventory", icon: Boxes, permission: PERMISSIONS.INVENTORY_READ },
  { label: "Orders", to: "/orders", icon: ClipboardList, permission: PERMISSIONS.ORDERS_READ },
  { label: "Customers", to: "/customers", icon: Users, permission: PERMISSIONS.CUSTOMERS_READ },
  { label: "Suppliers", to: "/suppliers", icon: Building2, permission: PERMISSIONS.SUPPLIERS_READ },
  { label: "Reports", to: "/reports", icon: BarChart3, permission: PERMISSIONS.REPORTS_VIEW },
  { label: "Notifications", to: "/notifications", icon: Bell, permission: PERMISSIONS.NOTIFICATIONS_READ },
  { label: "AI Assistant", to: "/ai-assistant", icon: Bot, permission: PERMISSIONS.AI_USE },
  { label: "User Management", to: "/users", icon: UserCog, permission: PERMISSIONS.USERS_MANAGE },
  { label: "Settings", to: "/settings", icon: Settings },
];

export function AppLayout({ children }: { children: ReactNode }) {
  const { user, logout, hasPermission } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);

  const notificationsQuery = useQuery({
    queryKey: ["notifications"],
    queryFn: notificationsApi.list,
    refetchInterval: 45000,
    enabled: Boolean(user),
  });

  const searchQuery = useQuery({
    queryKey: ["global-search", searchTerm],
    queryFn: () => dashboardApi.globalSearch(searchTerm),
    enabled: searchTerm.trim().length >= 2,
  });

  const unreadCount = notificationsQuery.data?.unreadCount ?? 0;

  const visibleNavItems = NAV_ITEMS.filter(
    (item) => !item.permission || hasPermission(item.permission)
  );

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-gradient-to-b from-slate-950 via-[#0f172a] to-[#171c3d] text-slate-200">
      {/* Brand */}
      <div className="h-16 px-5 flex items-center justify-between border-b border-white/10">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center shadow-inner">
            <ShieldCheck className="w-4 h-4 text-white" />
          </div>
          <div>
            <span className="text-sm font-bold tracking-tight text-white block leading-none">
              OIMS
            </span>
            <span className="text-[10px] text-indigo-300/80 uppercase tracking-widest">
              Enterprise
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 rounded-md text-slate-400 hover:text-white"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {visibleNavItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/"}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-indigo-600/90 text-white shadow-sm"
                    : "text-slate-300 hover:bg-white/5 hover:text-white"
                }`
              }
            >
              <span className="flex items-center gap-3">
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </span>
              {item.to === "/notifications" && unreadCount > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded-full bg-amber-500 text-slate-950">
                  {unreadCount}
                </span>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* User Footer + Logout */}
      <div className="p-3 border-t border-white/10 space-y-2">
        {user && (
          <div className="px-3 py-2 rounded-lg bg-white/5 border border-white/10">
            <p className="text-xs font-semibold text-white truncate">
              {user.fullName}
            </p>
            <p className="text-[11px] text-indigo-300 truncate">{user.roleName}</p>
          </div>
        )}
        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-rose-300 hover:bg-rose-500/15 hover:text-rose-200 transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>Logout</span>
        </button>
      </div>
    </div>
  );

  const results = searchQuery.data;
  const hasSearchResults =
    results &&
    (results.products.length > 0 ||
      results.orders.length > 0 ||
      results.customers.length > 0 ||
      results.suppliers.length > 0);

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-200">
        <div className="sticky top-0 h-screen">{renderSidebarContent()}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] h-full z-10">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1 max-w-lg">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Global Search */}
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
                placeholder="Global search: SKU, product, order #, customer..."
                className="w-full pl-9 pr-3 py-1.5 text-sm bg-slate-100/80 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />

              {searchFocused && searchTerm.trim().length >= 2 && (
                <div className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl p-2 z-50 max-h-80 overflow-y-auto">
                  {searchQuery.isFetching ? (
                    <p className="text-xs text-slate-500 p-2">Searching...</p>
                  ) : !hasSearchResults ? (
                    <p className="text-xs text-slate-500 p-2">
                      No matching records found.
                    </p>
                  ) : (
                    <div className="space-y-2 text-xs">
                      {results.products.length > 0 && (
                        <div>
                          <p className="px-2 py-1 font-semibold text-slate-400 uppercase text-[10px]">
                            Products
                          </p>
                          {results.products.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                setSearchTerm("");
                                navigate("/products");
                              }}
                              className="w-full text-left px-2 py-1.5 rounded hover:bg-slate-100 flex justify-between"
                            >
                              <span className="font-medium text-slate-800">
                                {p.name}
                              </span>
                              <span className="text-slate-500">{p.sku}</span>
                            </button>
                          ))}
                        </div>
                      )}
                      {results.orders.length > 0 && (
                        <div>
                          <p className="px-2 py-1 font-semibold text-slate-400 uppercase text-[10px]">
                            Orders
                          </p>
                          {results.orders.map((o) => (
                            <button
                              key={o.id}
                              type="button"
                              onClick={() => {
                                setSearchTerm("");
                                navigate("/orders");
                              }}
                              className="w-full text-left px-2 py-1.5 rounded hover:bg-slate-100 flex justify-between"
                            >
                              <span className="font-medium text-slate-800">
                                {o.orderNumber}
                              </span>
                              <span className="text-slate-500">
                                {o.status} · ${o.totalAmount}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                      {results.customers.length > 0 && (
                        <div>
                          <p className="px-2 py-1 font-semibold text-slate-400 uppercase text-[10px]">
                            Customers
                          </p>
                          {results.customers.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => {
                                setSearchTerm("");
                                navigate("/customers");
                              }}
                              className="w-full text-left px-2 py-1.5 rounded hover:bg-slate-100 flex justify-between"
                            >
                              <span className="font-medium text-slate-800">
                                {c.fullName}
                              </span>
                              <span className="text-slate-500">{c.email}</span>
                            </button>
                          ))}
                        </div>
                      )}
                      {results.suppliers.length > 0 && (
                        <div>
                          <p className="px-2 py-1 font-semibold text-slate-400 uppercase text-[10px]">
                            Suppliers
                          </p>
                          {results.suppliers.map((s) => (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => {
                                setSearchTerm("");
                                navigate("/suppliers");
                              }}
                              className="w-full text-left px-2 py-1.5 rounded hover:bg-slate-100 flex justify-between"
                            >
                              <span className="font-medium text-slate-800">
                                {s.name}
                              </span>
                              <span className="text-slate-500">{s.email}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate("/notifications")}
              className="relative p-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Notifications"
            >
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-amber-500" />
              )}
            </button>
            <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-slate-200">
              <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-xs font-semibold">
                {user?.fullName?.slice(0, 2).toUpperCase() ?? "OI"}
              </div>
              <div className="text-xs leading-tight">
                <p className="font-semibold text-slate-900">{user?.fullName}</p>
                <p className="text-slate-500">{user?.roleName}</p>
              </div>
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>

      {hasPermission(PERMISSIONS.AI_USE) && <FloatingAiAssistant />}
    </div>
  );
}
