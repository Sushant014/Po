import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';
import { auth, logOutUser } from './lib/firebase';
import {
  createDraftPoFromSuggestion,
  ensureUserProfile,
  ErpDataSnapshot,
  loadAllErpData,
  seedDemoDataset,
  subscribeToErpLiveSync,
  syncAutomatedStockAlerts,
} from './lib/erpService';
import { computeReplenishmentSuggestions, SuggestedPoDraft } from './lib/procurementEngine';
import { AppNotification, PurchaseRequisition, ROLE_MODULES, RoleCode, UserProfile } from './types/erp';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginView } from './components/LoginView';
import { AppShell, ModuleKey } from './components/AppShell';
import { DashboardModule } from './components/modules/DashboardModule';
import { PoPrefillPayload, PurchaseOrdersModule } from './components/modules/PurchaseOrdersModule';
import { ApprovalsModule } from './components/modules/ApprovalsModule';
import { PoTrackingRegisterModule } from './components/modules/PoTrackingRegisterModule';
import { RequisitionsModule } from './components/modules/RequisitionsModule';
import { GrnModule } from './components/modules/GrnModule';
import { InventoryModule } from './components/modules/InventoryModule';
import { VendorsModule } from './components/modules/VendorsModule';
import { ProductsModule } from './components/modules/ProductsModule';
import { InvoicesModule } from './components/modules/InvoicesModule';
import { ReportsModule } from './components/modules/ReportsModule';
import { NotificationsModule } from './components/modules/NotificationsModule';
import { UsersAdminModule } from './components/modules/UsersAdminModule';
import { VendorPortalModule } from './components/modules/VendorPortalModule';

const EMPTY_DATA: ErpDataSnapshot = {
  meta: null,
  stores: [],
  warehouses: [],
  categories: [],
  vendors: [],
  products: [],
  requisitions: [],
  purchaseOrders: [],
  poTracking: [],
  registerConfigs: [],
  grns: [],
  inventory: [],
  inventoryTransactions: [],
  invoices: [],
  payments: [],
  notifications: [],
  erpUsers: [],
  auditLogs: [],
};

function ErpWorkspace() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState<string>('');
  const [activeRole, setActiveRole] = useState<RoleCode>('PURCHASE_EXEC');

  const [data, setData] = useState<ErpDataSnapshot>(EMPTY_DATA);
  const [loadingData, setLoadingData] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const [activeModule, setActiveModule] = useState<ModuleKey>('dashboard');
  const [globalSearch, setGlobalSearch] = useState('');
  const [selectedPoId, setSelectedPoId] = useState<string | null>(null);
  const [poPrefill, setPoPrefill] = useState<PoPrefillPayload | null>(null);
  const [previewVendorId, setPreviewVendorId] = useState<string>('');
  const [toast, setToast] = useState<{ msg: string; tone: 'success' | 'error' } | null>(null);

  const autoAlertSyncedRef = useRef(false);

  const showToast = useCallback((msg: string, tone: 'success' | 'error' = 'success') => {
    setToast({ msg, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const refreshData = useCallback(async (prof?: UserProfile) => {
    const p = prof || profile;
    if (!p) return;
    setLoadingData(true);
    try {
      const isAdmin = p.role === 'SUPER_ADMIN';
      const canPayments = isAdmin || p.role === 'ACCOUNTS' || p.role === 'PURCHASE_MANAGER';
      const vendorScopeId = p.role === 'VENDOR' ? p.vendorId || '__unassigned__' : undefined;
      const snapshot = await loadAllErpData(isAdmin, canPayments, vendorScopeId);
      setData(snapshot);
      if (snapshot.vendors.length > 0) {
        setPreviewVendorId((curr) =>
          curr && snapshot.vendors.some((v) => v.id === curr) ? curr : snapshot.vendors[0].id
        );
      }
    } finally {
      setLoadingData(false);
    }
  }, [profile]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setFirebaseUser(u);
      setAuthError('');
      if (!u) {
        setProfile(null);
        setData(EMPTY_DATA);
        autoAlertSyncedRef.current = false;
        setAuthReady(true);
        return;
      }
      try {
        const prof = await ensureUserProfile();
        setProfile(prof);
        setActiveRole(prof.role);
        if (prof.role === 'VENDOR') {
          setActiveModule('vendor-portal');
        }
        if (prof.isActive === false) {
          setAuthError('Your account is currently deactivated. Contact the BharatiRetail Super Admin to re-enable access.');
          return;
        }
        await refreshData(prof);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to load your ERP profile.';
        setAuthError(msg);
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, []);

  // Real-time multi-user synchronization via Firestore onSnapshot listeners
  useEffect(() => {
    if (!firebaseUser || !profile) return;
    const vendorScopeId =
      profile.role === 'VENDOR' ? profile.vendorId || '__unassigned__' : undefined;
    const unsub = subscribeToErpLiveSync({
      uid: firebaseUser.uid,
      vendorScopeId,
      onRemoteChange: () => {
        refreshData(profile);
      },
    });
    return () => unsub();
  }, [firebaseUser, profile, refreshData]);

  // Automated Stock Monitoring & Reorder PO Suggestion computation (always live from DB state)
  const replenishment = useMemo(() => {
    if (profile?.role === 'VENDOR' || activeRole === 'VENDOR') {
      return { alerts: [], drafts: [] };
    }
    return computeReplenishmentSuggestions({
      inventory: data.inventory,
      products: data.products,
      vendors: data.vendors,
      purchaseOrders: data.purchaseOrders,
    });
  }, [profile?.role, activeRole, data.inventory, data.products, data.vendors, data.purchaseOrders]);

  // Automatically trigger deduplicated reorder notifications once inventory loads
  useEffect(() => {
    if (!profile || profile.role === 'VENDOR' || autoAlertSyncedRef.current || replenishment.alerts.length === 0) return;
    autoAlertSyncedRef.current = true;
    syncAutomatedStockAlerts(replenishment.alerts, data.notifications, activeRole)
      .then((count) => {
        if (count > 0) {
          refreshData(profile);
          showToast(
            `Automated Stock Monitor raised ${count} new reorder alert(s) and prepared ${replenishment.drafts.length} PO draft suggestion(s).`,
            'success'
          );
        }
      })
      .catch(() => {
        // non-blocking background alert sync
      });
  }, [profile, replenishment.alerts, replenishment.drafts.length, data.notifications, activeRole, refreshData, showToast]);

  const handleChangePreviewRole = (role: RoleCode) => {
    setActiveRole(role);
    const allowed = ROLE_MODULES[role] || [];
    if (role === 'VENDOR') {
      setActiveModule('vendor-portal');
    } else if (!allowed.includes(activeModule)) {
      setActiveModule('dashboard');
    }
  };

  const handleSeedDemo = async () => {
    setSeeding(true);
    try {
      await seedDemoDataset(activeRole);
      autoAlertSyncedRef.current = false;
      await refreshData();
      showToast('Demonstration dataset initialized (10 vendors, 50 SKUs, 25 POs, GRNs, invoices & low-stock alerts).', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load demonstration data.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  const handleOpenPo = (poId: string) => {
    setSelectedPoId(poId);
    setActiveModule('purchase-orders');
  };

  const handleConvertPrToPo = (pr: PurchaseRequisition) => {
    setSelectedPoId(null);
    setPoPrefill({ requisition: pr });
    setActiveModule('purchase-orders');
  };

  const handleReviewDraftInPoForm = (draft: SuggestedPoDraft) => {
    setSelectedPoId(null);
    setPoPrefill({ suggestion: draft });
    setActiveModule('purchase-orders');
  };

  const handleCreateDraftPoDirectly = async (draft: SuggestedPoDraft) => {
    const vendor = data.vendors.find((v) => v.id === draft.vendorId);
    const allLocs = [...data.warehouses, ...data.stores];
    const loc = allLocs.find((l) => l.id === draft.locationId || l.plantCode === draft.plantCode);
    if (!vendor || !loc) {
      showToast('Unable to resolve vendor or plant location for this suggestion.', 'error');
      return;
    }
    const productMap = new Map(data.products.map((p) => [p.id, p]));
    try {
      const poId = await createDraftPoFromSuggestion({
        suggestion: draft,
        vendor,
        location: loc,
        productMap,
        activeRole,
      });
      await refreshData();
      setSelectedPoId(poId);
      setActiveModule('purchase-orders');
      showToast(`Replenishment Draft PO created for ${vendor.companyName} (${draft.plantCode}).`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create replenishment draft PO.', 'error');
    }
  };

  const handleNavigateFromNotification = (n: AppNotification) => {
    if (activeRole === 'VENDOR') {
      setActiveModule('vendor-portal');
      return;
    }
    if (n.entityType === 'PURCHASE_ORDER' && n.entityId) {
      handleOpenPo(n.entityId);
    } else if (n.entityType === 'PO_TRACKING') {
      setActiveModule('po-tracking');
    } else if (n.entityType === 'INVOICE') {
      setActiveModule('invoices');
    } else if (n.entityType === 'INVENTORY') {
      setActiveModule('inventory');
    } else if (n.entityType === 'GRN') {
      setActiveModule('grn');
    }
  };

  const handleGlobalSearchSubmit = () => {
    if (!globalSearch.trim()) return;
    if (activeRole === 'VENDOR') {
      setActiveModule('vendor-portal');
      return;
    }
    if (activeModule !== 'purchase-orders' && activeModule !== 'po-tracking') {
      setSelectedPoId(null);
      setActiveModule('purchase-orders');
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F4F6F9] flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-medium text-slate-600">Loading BharatiRetail Procurement ERP...</p>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !profile || profile.isActive === false) {
    return (
      <LoginView
        externalError={authError}
        signedInEmail={firebaseUser?.email || undefined}
        onSignOut={firebaseUser ? () => logOutUser() : undefined}
      />
    );
  }

  const unreadCount = data.notifications.filter((n) => !n.isRead).length;
  const pendingApprovalsCount = data.purchaseOrders.filter((p) =>
    ['PENDING_L1', 'PENDING_L2', 'PENDING_FINAL'].includes(p.approvalStatus)
  ).length;
  const canCreatePo = ['SUPER_ADMIN', 'PURCHASE_MANAGER', 'PURCHASE_EXEC'].includes(activeRole);

  return (
    <AppShell
      profile={profile}
      activeRole={activeRole}
      onChangePreviewRole={handleChangePreviewRole}
      activeModule={activeModule}
      onSelectModule={(mod) => {
        if (mod !== 'purchase-orders') setSelectedPoId(null);
        setActiveModule(mod);
      }}
      globalSearch={globalSearch}
      onGlobalSearchChange={setGlobalSearch}
      onGlobalSearchSubmit={handleGlobalSearchSubmit}
      unreadNotifications={unreadCount}
      pendingApprovalsCount={pendingApprovalsCount}
      lowStockAlertCount={replenishment.alerts.length}
      isSeeded={Boolean(data.meta?.seeded)}
      seeding={seeding}
      onSeedDemoData={handleSeedDemo}
      refreshing={loadingData}
      onRefreshData={() => refreshData()}
      onSignOut={() => logOutUser()}
    >
      {activeModule === 'dashboard' && (
        <DashboardModule
          data={data}
          stockAlerts={replenishment.alerts}
          suggestedDrafts={replenishment.drafts}
          canCreatePo={canCreatePo}
          onOpenPo={handleOpenPo}
          onNavigate={(mod) => setActiveModule(mod)}
          onQuickCreateSuggestedDraft={handleCreateDraftPoDirectly}
        />
      )}

      {activeModule === 'purchase-orders' && (
        <PurchaseOrdersModule
          data={data}
          activeRole={activeRole}
          globalSearch={globalSearch}
          selectedPoId={selectedPoId}
          onSelectPoId={setSelectedPoId}
          prefill={poPrefill}
          onClearPrefill={() => setPoPrefill(null)}
          onRefresh={() => refreshData()}
          onToast={showToast}
        />
      )}

      {activeModule === 'po-tracking' && (
        <PoTrackingRegisterModule
          data={data}
          activeRole={activeRole}
          globalSearch={globalSearch}
          onOpenPo={handleOpenPo}
          onRefresh={() => refreshData()}
          onToast={showToast}
        />
      )}

      {activeModule === 'approvals' && (
        <ApprovalsModule
          data={data}
          activeRole={activeRole}
          onOpenPo={handleOpenPo}
          onRefresh={() => refreshData()}
          onToast={showToast}
        />
      )}

      {activeModule === 'requisitions' && (
        <RequisitionsModule
          data={data}
          activeRole={activeRole}
          onConvertPrToPo={handleConvertPrToPo}
          onRefresh={() => refreshData()}
          onToast={showToast}
        />
      )}

      {activeModule === 'grn' && (
        <GrnModule
          data={data}
          activeRole={activeRole}
          onOpenPo={handleOpenPo}
          onRefresh={() => refreshData()}
          onToast={showToast}
        />
      )}

      {activeModule === 'inventory' && (
        <InventoryModule
          data={data}
          activeRole={activeRole}
          stockAlerts={replenishment.alerts}
          suggestedDrafts={replenishment.drafts}
          onCreateDraftPoDirectly={handleCreateDraftPoDirectly}
          onReviewDraftInPoForm={handleReviewDraftInPoForm}
          onRefresh={() => refreshData()}
          onToast={showToast}
        />
      )}

      {activeModule === 'vendors' && (
        <VendorsModule
          data={data}
          activeRole={activeRole}
          onOpenPo={handleOpenPo}
          onRefresh={() => refreshData()}
          onToast={showToast}
        />
      )}

      {activeModule === 'products' && (
        <ProductsModule
          data={data}
          activeRole={activeRole}
          onRefresh={() => refreshData()}
          onToast={showToast}
        />
      )}

      {activeModule === 'invoices' && (
        <InvoicesModule
          data={data}
          activeRole={activeRole}
          onOpenPo={handleOpenPo}
          onRefresh={() => refreshData()}
          onToast={showToast}
        />
      )}

      {activeModule === 'reports' && <ReportsModule data={data} />}

      {activeModule === 'notifications' && (
        <NotificationsModule
          notifications={data.notifications}
          onNavigateFromNotification={handleNavigateFromNotification}
          onRefresh={() => refreshData()}
        />
      )}

      {activeModule === 'users' && (
        <UsersAdminModule
          data={data}
          activeRole={activeRole}
          onRefresh={() => refreshData()}
          onToast={showToast}
        />
      )}

      {activeModule === 'vendor-portal' && (
        <VendorPortalModule
          data={data}
          activeRole={activeRole}
          isAdminPreview={profile.role === 'SUPER_ADMIN'}
          selectedVendorId={
            profile.role === 'VENDOR' ? profile.vendorId || '' : previewVendorId
          }
          onChangePreviewVendorId={setPreviewVendorId}
          globalSearch={globalSearch}
          onRefresh={() => refreshData()}
          onToast={showToast}
        />
      )}

      {/* Toast Feedback Banner */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 max-w-md flex items-start gap-2.5 px-4 py-3 rounded-lg shadow-lg border text-xs no-print ${
            toast.tone === 'error'
              ? 'bg-red-50 border-red-200 text-red-900'
              : 'bg-slate-900 border-slate-800 text-white'
          }`}
        >
          {toast.tone === 'error' ? (
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          )}
          <span className="flex-1 leading-relaxed">{toast.msg}</span>
          <button type="button" onClick={() => setToast(null)} className="opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ErpWorkspace />
    </ErrorBoundary>
  );
}
