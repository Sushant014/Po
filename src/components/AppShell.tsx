import React, { useState } from 'react';
import {
  LayoutDashboard,
  FileText,
  Table2,
  CheckSquare,
  ClipboardList,
  PackageCheck,
  Warehouse,
  Building2,
  Boxes,
  ReceiptText,
  BarChart3,
  Bell,
  Users,
  Search,
  LogOut,
  Menu,
  X,
  Database,
  RefreshCw,
  AlertTriangle,
  Store,
} from 'lucide-react';
import { ROLE_LABELS, ROLE_MODULES, RoleCode, UserProfile } from '../types/erp';

export type ModuleKey =
  | 'dashboard'
  | 'purchase-orders'
  | 'po-tracking'
  | 'approvals'
  | 'requisitions'
  | 'grn'
  | 'inventory'
  | 'vendors'
  | 'products'
  | 'invoices'
  | 'reports'
  | 'notifications'
  | 'users'
  | 'vendor-portal';

interface NavItem {
  key: ModuleKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'Core' | 'Operations' | 'Masters & Finance' | 'System';
}

const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Core' },
  { key: 'purchase-orders', label: 'Purchase Orders', icon: FileText, group: 'Core' },
  { key: 'po-tracking', label: 'PO Tracking Register', icon: Table2, group: 'Core' },
  { key: 'approvals', label: 'Approvals Queue', icon: CheckSquare, group: 'Core' },
  { key: 'vendor-portal', label: 'Vendor Portal', icon: Store, group: 'Core' },
  { key: 'requisitions', label: 'Requisitions (PR)', icon: ClipboardList, group: 'Operations' },
  { key: 'grn', label: 'Goods Receipt (GRN)', icon: PackageCheck, group: 'Operations' },
  { key: 'inventory', label: 'Inventory & Monitor', icon: Warehouse, group: 'Operations' },
  { key: 'vendors', label: 'Vendor Master', icon: Building2, group: 'Masters & Finance' },
  { key: 'products', label: 'Product Catalog', icon: Boxes, group: 'Masters & Finance' },
  { key: 'invoices', label: 'Invoices & Payments', icon: ReceiptText, group: 'Masters & Finance' },
  { key: 'reports', label: 'Reports & Analytics', icon: BarChart3, group: 'Masters & Finance' },
  { key: 'notifications', label: 'Notifications', icon: Bell, group: 'System' },
  { key: 'users', label: 'Users & Audit Logs', icon: Users, group: 'System' },
];

interface AppShellProps {
  profile: UserProfile;
  activeRole: RoleCode;
  onChangePreviewRole: (role: RoleCode) => void;
  activeModule: ModuleKey;
  onSelectModule: (mod: ModuleKey) => void;
  globalSearch: string;
  onGlobalSearchChange: (q: string) => void;
  onGlobalSearchSubmit: () => void;
  unreadNotifications: number;
  pendingApprovalsCount: number;
  lowStockAlertCount: number;
  isSeeded: boolean;
  seeding: boolean;
  onSeedDemoData: () => void;
  refreshing: boolean;
  onRefreshData: () => void;
  onSignOut: () => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  profile,
  activeRole,
  onChangePreviewRole,
  activeModule,
  onSelectModule,
  globalSearch,
  onGlobalSearchChange,
  onGlobalSearchSubmit,
  unreadNotifications,
  pendingApprovalsCount,
  lowStockAlertCount,
  isSeeded,
  seeding,
  onSeedDemoData,
  refreshing,
  onRefreshData,
  onSignOut,
  children,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const allowedModules = ROLE_MODULES[activeRole] || ROLE_MODULES.PURCHASE_EXEC;
  const visibleNav = NAV_ITEMS.filter((item) => allowedModules.includes(item.key));
  const groups = ['Core', 'Operations', 'Masters & Finance', 'System'] as const;

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-[#0F172A] text-slate-200 select-none">
      {/* Brand Header */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-slate-800 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-md bg-blue-600 flex items-center justify-center shrink-0">
            <Building2 className="w-4 h-4 text-white" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white truncate leading-tight">BharatiRetail</p>
            <p className="text-[11px] text-slate-400 truncate">Procurement ERP</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded"
          aria-label="Close menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {groups.map((grp) => {
          const items = visibleNav.filter((i) => i.group === grp);
          if (items.length === 0) return null;
          return (
            <div key={grp}>
              <p className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                {grp}
              </p>
              <div className="space-y-0.5">
                {items.map((item) => {
                  const active = activeModule === item.key;
                  const Icon = item.icon;
                  let count = 0;
                  let countTone = 'bg-slate-700 text-slate-200';
                  if (item.key === 'approvals' && pendingApprovalsCount > 0) {
                    count = pendingApprovalsCount;
                    countTone = 'bg-amber-500/20 text-amber-300';
                  } else if (item.key === 'inventory' && lowStockAlertCount > 0) {
                    count = lowStockAlertCount;
                    countTone = 'bg-red-500/20 text-red-300';
                  } else if (item.key === 'notifications' && unreadNotifications > 0) {
                    count = unreadNotifications;
                    countTone = 'bg-blue-500/20 text-blue-300';
                  }

                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        onSelectModule(item.key);
                        setMobileOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-[13px] font-medium transition-colors text-left ${
                        active
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="w-4 h-4 shrink-0 opacity-90" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {count > 0 && (
                        <span
                          className={`text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded shrink-0 ${
                            active ? 'bg-white/20 text-white' : countTone
                          }`}
                        >
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Profile Footer */}
      <div className="p-3 border-t border-slate-800 shrink-0">
        <div className="px-2 py-1.5">
          <p className="text-xs font-medium text-white truncate">{profile.fullName}</p>
          <p className="text-[11px] text-slate-400 truncate">{profile.email}</p>
          <p className="text-[11px] text-blue-400 mt-0.5 font-medium">
            {ROLE_LABELS[activeRole]}
            {profile.assignedPlant ? ` · ${profile.assignedPlant}` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="mt-2 w-full flex items-center justify-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 border border-slate-700/80 transition-colors whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F4F6F9] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 fixed inset-y-0 left-0 z-30 no-print">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="w-64 max-w-[82vw] h-full shadow-xl">{renderSidebarContent()}</div>
          <div className="flex-1 bg-slate-900/50" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-60 min-w-0 flex flex-col min-h-screen">
        {/* Top Utility Header */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4 sticky top-0 z-20 no-print">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-md text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                onGlobalSearchSubmit();
              }}
              className="relative max-w-md w-full"
            >
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => onGlobalSearchChange(e.target.value)}
                placeholder={
                  activeRole === 'VENDOR'
                    ? 'Search issued PO number, SKU, GRN, or invoice...'
                    : 'Search PO number, vendor, SKU, or EAN...'
                }
                className="w-full pl-9 pr-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              />
            </form>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {profile.role === 'SUPER_ADMIN' && (
              <div className="hidden md:flex items-center gap-1.5 text-xs">
                <span className="text-slate-500 whitespace-nowrap">Role View:</span>
                <select
                  value={activeRole}
                  onChange={(e) => onChangePreviewRole(e.target.value as RoleCode)}
                  aria-label="Switch Role Preview"
                  className="bg-slate-50 border border-slate-200 rounded-md px-2 py-1 text-xs font-medium text-slate-700 focus:outline-none focus:border-blue-500"
                >
                  {(Object.keys(ROLE_LABELS) as RoleCode[]).map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {lowStockAlertCount > 0 && allowedModules.includes('inventory') && (
              <button
                type="button"
                onClick={() => onSelectModule('inventory')}
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md whitespace-nowrap shrink-0"
                title="View Below-Reorder Stock Alerts & Suggested PO Drafts"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span className="tabular-nums">{lowStockAlertCount} Reorder Alerts</span>
              </button>
            )}

            <button
              type="button"
              onClick={onRefreshData}
              disabled={refreshing}
              className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md"
              title="Refresh live database records"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => onSelectModule('notifications')}
              className="relative p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md"
              title="Notification Centre"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                  {unreadNotifications > 99 ? '99+' : unreadNotifications}
                </span>
              )}
            </button>
          </div>
        </header>

        {/* Guarded One-Time Demo Dataset Banner */}
        {!isSeeded && profile.role === 'SUPER_ADMIN' && (
          <div className="bg-blue-50 border-b border-blue-200 px-4 lg:px-6 py-3 flex flex-wrap items-center justify-between gap-3 no-print">
            <div className="flex items-center gap-2.5 text-sm text-blue-950">
              <Database className="w-4 h-4 text-blue-600 shrink-0" />
              <span>
                Your Firestore procurement database is empty. Load the demonstration dataset (10 vendors, 50 SKUs, 5 stores, 2 warehouses, 25 POs, GRNs, invoices & low-stock alerts) to explore all ERP workflows immediately.
              </span>
            </div>
            <button
              type="button"
              onClick={onSeedDemoData}
              disabled={seeding}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-medium whitespace-nowrap shrink-0"
            >
              {seeding ? 'Loading Demo Dataset...' : 'Load Demonstration Data'}
            </button>
          </div>
        )}

        {/* Active Workspace Canvas */}
        <main className="flex-1 p-4 lg:p-6 min-w-0 max-w-[1680px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};
