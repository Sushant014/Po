import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  BellRing,
  FilePlus2,
  FileEdit,
  History,
  RefreshCw,
  Search,
  Warehouse,
  X,
} from 'lucide-react';
import { InventoryRecord, RoleCode } from '../../types/erp';
import {
  ErpDataSnapshot,
  postInventoryMovement,
  syncAutomatedStockAlerts,
} from '../../lib/erpService';
import { StockAlertItem, SuggestedPoDraft } from '../../lib/procurementEngine';
import { formatINR, formatTimestampIN } from '../../lib/format';
import { StatusTag } from '../StatusIndicator';

interface InventoryModuleProps {
  data: ErpDataSnapshot;
  activeRole: RoleCode;
  stockAlerts: StockAlertItem[];
  suggestedDrafts: SuggestedPoDraft[];
  onCreateDraftPoDirectly: (draft: SuggestedPoDraft) => Promise<void>;
  onReviewDraftInPoForm: (draft: SuggestedPoDraft) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

export const InventoryModule: React.FC<InventoryModuleProps> = ({
  data,
  activeRole,
  stockAlerts,
  suggestedDrafts,
  onCreateDraftPoDirectly,
  onReviewDraftInPoForm,
  onRefresh,
  onToast,
}) => {
  const canAdjust = ['SUPER_ADMIN', 'WAREHOUSE_MANAGER', 'STORE_MANAGER', 'PURCHASE_MANAGER'].includes(activeRole);
  const canCreatePo = ['SUPER_ADMIN', 'PURCHASE_MANAGER', 'PURCHASE_EXEC'].includes(activeRole);

  const [tab, setTab] = useState<'monitor' | 'stock' | 'history'>(
    stockAlerts.length > 0 ? 'monitor' : 'stock'
  );
  const [search, setSearch] = useState('');
  const [plantFilter, setPlantFilter] = useState('ALL');
  const [lowStockOnly, setLowStockOnly] = useState(false);

  const [adjustTarget, setAdjustTarget] = useState<InventoryRecord | null>(null);
  const [txnType, setTxnType] = useState<'STOCK_OUT' | 'ADJUSTMENT_PLUS' | 'ADJUSTMENT_MINUS'>('STOCK_OUT');
  const [qty, setQty] = useState(10);
  const [remarks, setRemarks] = useState('');
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [draftBusyKey, setDraftBusyKey] = useState<string | null>(null);

  const plants = useMemo(
    () => Array.from(new Set(data.inventory.map((i) => i.plantCode))).sort(),
    [data.inventory]
  );

  const filteredStock = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.inventory.filter((inv) => {
      if (plantFilter !== 'ALL' && inv.plantCode !== plantFilter) return false;
      if (lowStockOnly && inv.availableStock > inv.reorderLevel) return false;
      if (q && !`${inv.sku} ${inv.productName} ${inv.plantCode} ${inv.locationName}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [data.inventory, search, plantFilter, lowStockOnly]);

  const handleRunAutoScan = async () => {
    setScanning(true);
    try {
      const raised = await syncAutomatedStockAlerts(stockAlerts, data.notifications, activeRole);
      await onRefresh();
      if (raised > 0) {
        onToast(`Automated stock scan triggered ${raised} new reorder alert notification(s).`, 'success');
      } else if (stockAlerts.length > 0) {
        onToast(`All ${stockAlerts.length} below-reorder item(s) already have active unread alerts.`, 'success');
      } else {
        onToast('All monitored SKUs are currently above their reorder levels.', 'success');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Stock scan failed.', 'error');
    } finally {
      setScanning(false);
    }
  };

  const handleDirectDraft = async (draft: SuggestedPoDraft) => {
    setDraftBusyKey(draft.suggestionKey);
    try {
      await onCreateDraftPoDirectly(draft);
    } finally {
      setDraftBusyKey(null);
    }
  };

  const handleSubmitMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget || qty <= 0) return;
    setBusy(true);
    try {
      await postInventoryMovement({
        record: adjustTarget,
        txnType,
        quantity: qty,
        remarks: remarks || `Manual ${txnType.replaceAll('_', ' ')}`,
        activeRole,
      });
      const projected =
        txnType === 'ADJUSTMENT_PLUS'
          ? adjustTarget.availableStock + qty
          : adjustTarget.availableStock - qty;
      setAdjustTarget(null);
      setRemarks('');
      await onRefresh();
      if (projected <= adjustTarget.reorderLevel) {
        onToast(
          `Movement posted. ${adjustTarget.sku} dropped to ${projected} ${adjustTarget.uom} — automatic reorder alert & PO suggestion triggered!`,
          'success'
        );
      } else {
        onToast('Inventory stock movement posted.', 'success');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Stock movement failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const criticalCount = stockAlerts.filter((a) => a.severity === 'CRITICAL').length;
  const totalEstimatedReplenish = suggestedDrafts.reduce((s, d) => s + d.estimatedPoValue, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Inventory & Automated Stock Monitor</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time warehouse & store stock ledger with automated reorder threshold monitoring, alert dispatch, and PO draft suggestions
          </p>
        </div>
        <button
          type="button"
          disabled={scanning}
          onClick={handleRunAutoScan}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-md whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
          {scanning ? 'Scanning Stock...' : 'Run Automated Stock Scan'}
        </button>
      </div>

      {/* Top KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <p className="text-xs text-slate-500">Tracked Stock Records</p>
          <p className="text-xl font-semibold text-slate-900 mt-1 tabular-nums">{data.inventory.length}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <p className="text-xs text-slate-500">Below Reorder Alerts</p>
          <p className={`text-xl font-semibold mt-1 tabular-nums ${stockAlerts.length > 0 ? 'text-red-600' : 'text-emerald-700'}`}>
            {stockAlerts.length}
            {criticalCount > 0 && <span className="text-xs font-normal text-red-500 ml-1.5">({criticalCount} Critical)</span>}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <p className="text-xs text-slate-500">Suggested Draft POs</p>
          <p className="text-xl font-semibold text-blue-700 mt-1 tabular-nums">{suggestedDrafts.length}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <p className="text-xs text-slate-500">Est. Replenishment Spend</p>
          <p className="text-xl font-semibold text-slate-900 mt-1 tabular-nums">{formatINR(totalEstimatedReplenish)}</p>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2">
        {[
          { key: 'monitor', label: `Automated Reorder Monitor (${stockAlerts.length})`, icon: BellRing },
          { key: 'stock', label: `Plant Stock Ledger (${data.inventory.length})`, icon: Warehouse },
          { key: 'history', label: `Movement History (${data.inventoryTransactions.length})`, icon: History },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key as typeof tab)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                active ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: AUTOMATED STOCK MONITOR & SUGGESTED PO DRAFTS */}
      {tab === 'monitor' && (
        <div className="space-y-5">
          {/* Suggested PO Drafts grouped by Vendor + Plant */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">
                Suggested Purchase Order Drafts ({suggestedDrafts.length})
              </h2>
              <span className="text-[11px] text-slate-500">
                Automatically grouped by preferred supplier & receiving plant · Accounts for MOQ and open in-transit PO quantities
              </span>
            </div>

            {suggestedDrafts.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-lg p-6 text-center text-xs text-slate-500">
                No replenishment PO drafts needed right now. Any SKU that drops below its reorder level (via Stock Out or Adjustment) will appear here immediately.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {suggestedDrafts.map((draft) => (
                  <div key={draft.suggestionKey} className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-slate-900">{draft.vendorName}</span>
                            <StatusTag status={draft.highestSeverity} />
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            Vendor: <span className="font-mono">{draft.vendorCode}</span> · Destination:{' '}
                            <span className="font-mono text-slate-700">{draft.plantCode}</span> ({draft.locationName})
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-bold text-slate-900 tabular-nums">{formatINR(draft.estimatedPoValue)}</p>
                          <p className="text-[10px] text-slate-400">Est. incl. GST</p>
                        </div>
                      </div>

                      <div className="mt-3 border border-slate-200 rounded overflow-hidden">
                        <table className="w-full text-[11px]">
                          <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                            <tr>
                              <th className="px-2.5 py-1.5 text-left font-medium">SKU / Item</th>
                              <th className="px-2 py-1.5 text-right font-medium">Avail / Reorder</th>
                              <th className="px-2 py-1.5 text-right font-medium">In-Transit</th>
                              <th className="px-2.5 py-1.5 text-right font-medium">Suggest Qty</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {draft.items.map((item) => (
                              <tr key={item.inventoryId}>
                                <td className="px-2.5 py-1.5">
                                  <span className="font-mono font-medium text-slate-800">{item.sku}</span>
                                  <div className="text-[10px] text-slate-500 truncate max-w-[180px]">{item.productName}</div>
                                </td>
                                <td className="px-2 py-1.5 text-right tabular-nums">
                                  <span className="font-semibold text-red-600">{item.availableStock}</span>
                                  <span className="text-slate-400"> / {item.reorderLevel}</span>
                                </td>
                                <td className="px-2 py-1.5 text-right tabular-nums text-slate-600">{item.inTransitQty}</td>
                                <td className="px-2.5 py-1.5 text-right font-semibold tabular-nums text-blue-700">
                                  {item.suggestedOrderQty} {item.uom}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {canCreatePo && (
                      <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => onReviewDraftInPoForm(draft)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-md whitespace-nowrap"
                        >
                          <FileEdit className="w-3.5 h-3.5" /> Review in PO Form
                        </button>
                        <button
                          type="button"
                          disabled={draftBusyKey === draft.suggestionKey}
                          onClick={() => handleDirectDraft(draft)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-md whitespace-nowrap"
                        >
                          <FilePlus2 className="w-3.5 h-3.5" />
                          {draftBusyKey === draft.suggestionKey ? 'Creating Draft...' : 'Auto-Create Draft PO'}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* All Below-Reorder Alerts Detail Table */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Active Below-Reorder Stock Alerts</h3>
              <span className="text-xs text-slate-500">Threshold: Available ≤ Reorder Level</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs whitespace-nowrap">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">Severity</th>
                    <th className="px-3 py-2 text-left font-medium">SKU</th>
                    <th className="px-3 py-2 text-left font-medium">Product</th>
                    <th className="px-3 py-2 text-left font-medium">Plant</th>
                    <th className="px-3 py-2 text-right font-medium">Available</th>
                    <th className="px-3 py-2 text-right font-medium">Reorder Level</th>
                    <th className="px-3 py-2 text-right font-medium">Open PO In-Transit</th>
                    <th className="px-3 py-2 text-right font-medium">Suggested Qty</th>
                    <th className="px-3 py-2 text-left font-medium">Preferred Vendor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {stockAlerts.map((a) => (
                    <tr key={a.inventoryId} className="hover:bg-slate-50">
                      <td className="px-3 py-2"><StatusTag status={a.severity} /></td>
                      <td className="px-3 py-2 font-mono font-medium text-slate-900">{a.sku}</td>
                      <td className="px-3 py-2 text-slate-800">{a.productName}</td>
                      <td className="px-3 py-2 font-mono text-slate-700">{a.plantCode}</td>
                      <td className="px-3 py-2 text-right tabular-nums font-semibold text-red-600">
                        {a.availableStock} {a.uom}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{a.reorderLevel}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-600">{a.inTransitQty}</td>
                      <td className="px-3 py-2 text-right tabular-nums font-semibold text-blue-700">
                        {a.suggestedOrderQty > 0 ? `${a.suggestedOrderQty} ${a.uom}` : 'Covered by Open PO'}
                      </td>
                      <td className="px-3 py-2 text-slate-700">{a.preferredVendorName}</td>
                    </tr>
                  ))}
                  {stockAlerts.length === 0 && (
                    <tr>
                      <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                        All stocked items are healthy and above reorder thresholds.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PLANT STOCK LEDGER */}
      {tab === 'stock' && (
        <div className="space-y-3">
          <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap items-center gap-3 text-xs">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search SKU, product, or plant..."
                className="w-full pl-8 pr-2.5 py-1.5 border border-slate-200 rounded-md"
              />
            </div>
            <select
              value={plantFilter}
              onChange={(e) => setPlantFilter(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-200 rounded-md bg-white"
            >
              <option value="ALL">All Plants / Warehouses</option>
              {plants.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
            <label className="flex items-center gap-1.5 text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={lowStockOnly}
                onChange={(e) => setLowStockOnly(e.target.checked)}
              />
              Low Stock Only
            </label>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs whitespace-nowrap">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2.5 text-left font-medium">SKU</th>
                    <th className="px-3 py-2.5 text-left font-medium">Product</th>
                    <th className="px-3 py-2.5 text-left font-medium">Plant / Location</th>
                    <th className="px-3 py-2.5 text-right font-medium">Available</th>
                    <th className="px-3 py-2.5 text-right font-medium">Reserved</th>
                    <th className="px-3 py-2.5 text-right font-medium">Ordered</th>
                    <th className="px-3 py-2.5 text-right font-medium">Received</th>
                    <th className="px-3 py-2.5 text-right font-medium">Reorder Level</th>
                    <th className="px-3 py-2.5 text-left font-medium">Health</th>
                    {canAdjust && <th className="px-3 py-2.5 text-right font-medium">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStock.map((inv) => {
                    const isLow = inv.availableStock <= inv.reorderLevel;
                    return (
                      <tr key={inv.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2.5 font-mono font-semibold text-slate-900">{inv.sku}</td>
                        <td className="px-3 py-2.5 text-slate-800">{inv.productName}</td>
                        <td className="px-3 py-2.5">
                          <span className="font-mono text-slate-800">{inv.plantCode}</span>
                          <span className="text-slate-400 ml-1.5 text-[11px]">{inv.locationName}</span>
                        </td>
                        <td className={`px-3 py-2.5 text-right tabular-nums font-semibold ${isLow ? 'text-red-600' : 'text-slate-900'}`}>
                          {inv.availableStock} {inv.uom}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-slate-600">{inv.reservedStock}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-slate-600">{inv.orderedStock}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-slate-600">{inv.receivedStock}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">{inv.reorderLevel}</td>
                        <td className="px-3 py-2.5">
                          {isLow ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded">
                              <AlertTriangle className="w-3 h-3" /> Low Stock
                            </span>
                          ) : (
                            <StatusTag status="ACTIVE" labelOverride="Healthy" />
                          )}
                        </td>
                        {canAdjust && (
                          <td className="px-3 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setAdjustTarget(inv);
                                setTxnType('STOCK_OUT');
                                setQty(10);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                            >
                              <ArrowDownUp className="w-3 h-3" /> Adjust
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: MOVEMENT HISTORY */}
      {tab === 'history' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs whitespace-nowrap">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2.5 text-left font-medium">Timestamp</th>
                  <th className="px-3 py-2.5 text-left font-medium">SKU</th>
                  <th className="px-3 py-2.5 text-left font-medium">Product</th>
                  <th className="px-3 py-2.5 text-left font-medium">Plant</th>
                  <th className="px-3 py-2.5 text-left font-medium">Type</th>
                  <th className="px-3 py-2.5 text-right font-medium">Qty</th>
                  <th className="px-3 py-2.5 text-left font-medium">Reference</th>
                  <th className="px-3 py-2.5 text-left font-medium">By / Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.inventoryTransactions.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 tabular-nums text-slate-500">{formatTimestampIN(t.createdAt)}</td>
                    <td className="px-3 py-2 font-mono font-medium text-slate-900">{t.sku}</td>
                    <td className="px-3 py-2 text-slate-700">{t.productName}</td>
                    <td className="px-3 py-2 font-mono text-slate-600">{t.plantCode}</td>
                    <td className="px-3 py-2"><StatusTag status={t.txnType} /></td>
                    <td className="px-3 py-2 text-right tabular-nums font-semibold">{t.quantity}</td>
                    <td className="px-3 py-2 font-mono text-slate-600">{t.referenceCode}</td>
                    <td className="px-3 py-2 text-slate-600">
                      {t.createdByName} {t.remarks ? `· ${t.remarks}` : ''}
                    </td>
                  </tr>
                ))}
                {data.inventoryTransactions.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                      No manual or GRN inventory movements recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Stock Movement Modal */}
      {adjustTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleSubmitMovement} className="bg-white rounded-lg max-w-md w-full p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Stock Movement · <span className="font-mono">{adjustTarget.sku}</span> ({adjustTarget.plantCode})
              </h3>
              <button type="button" onClick={() => setAdjustTarget(null)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-slate-600">
              Current Available: <strong className="tabular-nums">{adjustTarget.availableStock} {adjustTarget.uom}</strong> · Reorder Level:{' '}
              <strong className="tabular-nums">{adjustTarget.reorderLevel}</strong>
            </p>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Movement Type</label>
              <select
                value={txnType}
                onChange={(e) => setTxnType(e.target.value as typeof txnType)}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white"
              >
                <option value="STOCK_OUT">Stock Out (Store Issue / Sales Dispatch)</option>
                <option value="ADJUSTMENT_MINUS">Audit Adjustment (− Shrinkage / Damage)</option>
                <option value="ADJUSTMENT_PLUS">Audit Adjustment (+ Excess Found)</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Quantity ({adjustTarget.uom})</label>
              <input
                type="number"
                min={1}
                value={qty}
                onChange={(e) => setQty(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Remarks</label>
              <input
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Reason for stock movement..."
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setAdjustTarget(null)} className="px-3 py-1.5 bg-slate-100 rounded-md">
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-3.5 py-1.5 font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md"
              >
                Post Movement
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
