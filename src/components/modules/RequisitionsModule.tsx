import React, { useState } from 'react';
import { Plus, ArrowRight, CheckCircle2, XCircle, Trash2 } from 'lucide-react';
import { PurchaseRequisition, RoleCode } from '../../types/erp';
import { createPurchaseRequisition, ErpDataSnapshot, transitionRequisition } from '../../lib/erpService';
import { formatDateIN } from '../../lib/format';
import { StatusTag } from '../StatusIndicator';

interface RequisitionsModuleProps {
  data: ErpDataSnapshot;
  activeRole: RoleCode;
  onConvertPrToPo: (pr: PurchaseRequisition) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

export const RequisitionsModule: React.FC<RequisitionsModuleProps> = ({
  data,
  activeRole,
  onConvertPrToPo,
  onRefresh,
  onToast,
}) => {
  const canRaise = ['SUPER_ADMIN', 'STORE_MANAGER', 'PURCHASE_MANAGER', 'PURCHASE_EXEC'].includes(activeRole);
  const canApprove = ['SUPER_ADMIN', 'PURCHASE_MANAGER'].includes(activeRole);
  const canConvert = ['SUPER_ADMIN', 'PURCHASE_MANAGER', 'PURCHASE_EXEC'].includes(activeRole);

  const [showCreate, setShowCreate] = useState(false);
  const [storeId, setStoreId] = useState(data.stores[0]?.id || '');
  const [department, setDepartment] = useState('Grocery & Staples');
  const [requiredDeliveryDate, setRequiredDeliveryDate] = useState(
    new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10)
  );
  const [priority, setPriority] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'>('HIGH');
  const [reason, setReason] = useState('');
  const [prLines, setPrLines] = useState<Array<{ productId: string; requiredQty: number }>>([
    { productId: data.products[0]?.id || '', requiredQty: 30 },
  ]);
  const [busy, setBusy] = useState(false);

  const handleCreatePr = async (e: React.FormEvent) => {
    e.preventDefault();
    const store = data.stores.find((s) => s.id === storeId) || data.stores[0];
    if (!store) {
      onToast('No store locations available.', 'error');
      return;
    }
    const resolvedItems = prLines
      .map((l) => {
        const prod = data.products.find((p) => p.id === l.productId);
        return prod && l.requiredQty > 0 ? { product: prod, requiredQty: l.requiredQty } : null;
      })
      .filter(Boolean) as Array<{ product: (typeof data.products)[0]; requiredQty: number }>;

    if (resolvedItems.length === 0 || !reason.trim()) {
      onToast('Select at least one SKU and provide a requisition reason.', 'error');
      return;
    }

    setBusy(true);
    try {
      await createPurchaseRequisition({
        store,
        department,
        requiredDeliveryDate,
        priority,
        reason,
        items: resolvedItems,
        activeRole,
      });
      setShowCreate(false);
      setReason('');
      await onRefresh();
      onToast('Store Purchase Requisition raised successfully.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to create PR.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleTransition = async (pr: PurchaseRequisition, status: PurchaseRequisition['status']) => {
    setBusy(true);
    try {
      await transitionRequisition(pr, status, activeRole);
      await onRefresh();
      onToast(`${pr.prNumber} updated to ${status.replaceAll('_', ' ')}.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to update PR status.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Purchase Requisitions (Store Indents)</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Store replenishment workflow · Raise PR → Manager Approval → Purchase Review → Convert to Purchase Order
          </p>
        </div>
        {canRaise && (
          <button
            type="button"
            onClick={() => {
              if (!storeId && data.stores[0]) setStoreId(data.stores[0].id);
              if (!prLines[0]?.productId && data.products[0]) {
                setPrLines([{ productId: data.products[0].id, requiredQty: 30 }]);
              }
              setShowCreate((s) => !s);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" /> Raise Purchase Requisition
          </button>
        )}
      </div>

      {showCreate && (
        <form onSubmit={handleCreatePr} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs">
          <h2 className="text-sm font-semibold text-slate-900">New Store Purchase Requisition</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Store *</label>
              <select
                value={storeId}
                onChange={(e) => setStoreId(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white"
              >
                {data.stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.plantCode} — {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Department</label>
              <input
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Required By Date</label>
              <input
                type="date"
                value={requiredDeliveryDate}
                onChange={(e) => setRequiredDeliveryDate(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as typeof priority)}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white"
              >
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="URGENT">Urgent</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-medium text-slate-700">Requested SKUs</span>
              <button
                type="button"
                onClick={() =>
                  setPrLines((prev) => [...prev, { productId: data.products[0]?.id || '', requiredQty: 20 }])
                }
                className="text-blue-600 hover:underline font-medium"
              >
                + Add Item
              </button>
            </div>
            {prLines.map((line, i) => (
              <div key={i} className="flex gap-2 items-center">
                <select
                  value={line.productId}
                  onChange={(e) =>
                    setPrLines((prev) => prev.map((r, idx) => (idx === i ? { ...r, productId: e.target.value } : r)))
                  }
                  className="flex-1 px-2.5 py-1.5 border border-slate-200 rounded bg-white"
                >
                  {data.products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.sku} — {p.name} ({p.uom})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  value={line.requiredQty}
                  onChange={(e) =>
                    setPrLines((prev) =>
                      prev.map((r, idx) => (idx === i ? { ...r, requiredQty: Number(e.target.value) } : r))
                    )
                  }
                  className="w-24 px-2.5 py-1.5 border border-slate-200 rounded text-right tabular-nums"
                />
                {prLines.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setPrLines((prev) => prev.filter((_, idx) => idx !== i))}
                    className="p-1.5 text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Business Justification / Reason *</label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Weekend promotion replenishment & low shelf stock"
              className="w-full px-2.5 py-1.5 border border-slate-200 rounded"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowCreate(false)} className="px-3 py-1.5 bg-slate-100 rounded-md">
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-1.5 font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md"
            >
              Submit Requisition
            </button>
          </div>
        </form>
      )}

      {/* PR Register Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs whitespace-nowrap">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-3 py-2.5 text-left font-medium">PR Number</th>
                <th className="px-3 py-2.5 text-left font-medium">Date</th>
                <th className="px-3 py-2.5 text-left font-medium">Store / Plant</th>
                <th className="px-3 py-2.5 text-left font-medium">Items Requested</th>
                <th className="px-3 py-2.5 text-left font-medium">Priority</th>
                <th className="px-3 py-2.5 text-left font-medium">Required By</th>
                <th className="px-3 py-2.5 text-left font-medium">Status</th>
                <th className="px-3 py-2.5 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.requisitions.map((pr) => (
                <tr key={pr.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2.5 font-mono font-semibold text-slate-900">{pr.prNumber}</td>
                  <td className="px-3 py-2.5 tabular-nums text-slate-600">{formatDateIN(pr.requestDate)}</td>
                  <td className="px-3 py-2.5">
                    <span className="font-mono text-slate-800">{pr.plantCode}</span>
                    <div className="text-[11px] text-slate-500">{pr.storeName}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    {pr.items.map((it, idx) => (
                      <div key={idx} className="text-slate-700">
                        <span className="font-mono">{it.sku}</span> · {it.productName} (
                        <strong className="tabular-nums">{it.requiredQty} {it.uom}</strong>)
                      </div>
                    ))}
                    <div className="text-[11px] text-slate-400 truncate max-w-[260px]">{pr.reason}</div>
                  </td>
                  <td className="px-3 py-2.5"><StatusTag status={pr.priority} /></td>
                  <td className="px-3 py-2.5 tabular-nums text-slate-600">{formatDateIN(pr.requiredDeliveryDate)}</td>
                  <td className="px-3 py-2.5"><StatusTag status={pr.status} /></td>
                  <td className="px-3 py-2.5 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {canApprove && pr.status === 'PENDING_MANAGER' && (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleTransition(pr, 'MANAGER_APPROVED')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded"
                          >
                            <CheckCircle2 className="w-3 h-3" /> Approve
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleTransition(pr, 'REJECTED')}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded"
                          >
                            <XCircle className="w-3 h-3" /> Reject
                          </button>
                        </>
                      )}
                      {canConvert && ['MANAGER_APPROVED', 'PURCHASE_REVIEW'].includes(pr.status) && (
                        <button
                          type="button"
                          onClick={() => onConvertPrToPo(pr)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white bg-blue-600 hover:bg-blue-700 rounded whitespace-nowrap"
                        >
                          Convert to PO <ArrowRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {data.requisitions.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                    No purchase requisitions recorded.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
