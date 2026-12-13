import React, { useMemo, useState } from 'react';
import { PackageCheck, Plus } from 'lucide-react';
import { RoleCode } from '../../types/erp';
import { ErpDataSnapshot, recordGoodsReceiptNote } from '../../lib/erpService';
import { formatDateIN } from '../../lib/format';
import { StatusTag } from '../StatusIndicator';

interface GrnModuleProps {
  data: ErpDataSnapshot;
  activeRole: RoleCode;
  onOpenPo: (poId: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

export const GrnModule: React.FC<GrnModuleProps> = ({
  data,
  activeRole,
  onOpenPo,
  onRefresh,
  onToast,
}) => {
  const canRecordGrn = ['SUPER_ADMIN', 'WAREHOUSE_MANAGER', 'STORE_MANAGER'].includes(activeRole);
  const productMap = useMemo(() => new Map(data.products.map((p) => [p.id, p])), [data.products]);

  const eligiblePos = useMemo(
    () =>
      data.purchaseOrders.filter(
        (po) =>
          po.approvalStatus === 'APPROVED' &&
          po.deliveryStatus !== 'FULLY_DELIVERED' &&
          po.items.some((i) => i.receivedQty < i.orderedQty)
      ),
    [data.purchaseOrders]
  );

  const [showForm, setShowForm] = useState(false);
  const [selectedPoId, setSelectedPoId] = useState('');
  const [receiptDate, setReceiptDate] = useState(new Date().toISOString().slice(0, 10));
  const [challanNumber, setChallanNumber] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [inspectionRemarks, setInspectionRemarks] = useState('Physical count & expiry QC verified at receiving dock.');
  const [attachmentText, setAttachmentText] = useState('');
  const [lines, setLines] = useState<
    Array<{
      productId: string;
      sku: string;
      productName: string;
      orderedQty: number;
      prevReceived: number;
      receivedQty: number;
      acceptedQty: number;
      rejectedQty: number;
      damagedQty: number;
      qcRemarks: string;
    }>
  >([]);
  const [busy, setBusy] = useState(false);

  const selectPoForGrn = (poId: string) => {
    setSelectedPoId(poId);
    const po = eligiblePos.find((p) => p.id === poId);
    if (!po) {
      setLines([]);
      return;
    }
    setLines(
      po.items.map((it) => {
        const rem = Math.max(0, it.orderedQty - it.receivedQty);
        return {
          productId: it.productId,
          sku: it.sku,
          productName: it.productName,
          orderedQty: it.orderedQty,
          prevReceived: it.receivedQty,
          receivedQty: rem,
          acceptedQty: rem,
          rejectedQty: 0,
          damagedQty: 0,
          qcRemarks: 'QC Passed',
        };
      })
    );
  };

  const handleSubmitGrn = async (e: React.FormEvent) => {
    e.preventDefault();
    const po = eligiblePos.find((p) => p.id === selectedPoId);
    if (!po) {
      onToast('Select an eligible Approved PO.', 'error');
      return;
    }
    setBusy(true);
    try {
      const grnNo = await recordGoodsReceiptNote({
        po,
        receiptDate,
        challanNumber,
        vehicleNumber,
        inspectionRemarks,
        attachmentNames: attachmentText.trim() ? [attachmentText.trim()] : [],
        lines: lines.map((l) => ({
          productId: l.productId,
          receivedQty: l.receivedQty,
          acceptedQty: l.acceptedQty,
          rejectedQty: l.rejectedQty,
          damagedQty: l.damagedQty,
          qcRemarks: l.qcRemarks,
        })),
        existingTracking: data.poTracking,
        existingInventory: data.inventory,
        productMap,
        activeRole,
      });
      setShowForm(false);
      setChallanNumber('');
      setVehicleNumber('');
      setAttachmentText('');
      await onRefresh();
      onToast(`${grnNo} recorded! PO, PO Tracking Register, and Inventory stock synchronized.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to record GRN.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Goods Receipt Note (GRN) Management</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Record full or partial deliveries · Automatically updates PO status, PO Tracking Register balance, and Inventory (accepted qty only)
          </p>
        </div>
        {canRecordGrn && (
          <button
            type="button"
            onClick={() => {
              if (!showForm && eligiblePos[0]) {
                selectPoForGrn(eligiblePos[0].id);
              }
              setShowForm((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" /> Record New GRN
          </button>
        )}
      </div>

      {showForm && (
        <form onSubmit={handleSubmitGrn} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <PackageCheck className="w-4 h-4 text-blue-600" />
            Receive Goods Against Approved Purchase Order
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="lg:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Approved Purchase Order *</label>
              <select
                value={selectedPoId}
                onChange={(e) => selectPoForGrn(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white"
              >
                <option value="">Select PO...</option>
                {eligiblePos.map((po) => (
                  <option key={po.id} value={po.id}>
                    {po.poNumber} · {po.vendorName} ({po.plantCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Receipt Date *</label>
              <input
                type="date"
                value={receiptDate}
                onChange={(e) => setReceiptDate(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Delivery Challan / LR No.</label>
              <input
                type="text"
                value={challanNumber}
                onChange={(e) => setChallanNumber(e.target.value)}
                placeholder="e.g. CHLN-2026-412"
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Vehicle Number</label>
              <input
                type="text"
                value={vehicleNumber}
                onChange={(e) => setVehicleNumber(e.target.value)}
                placeholder="e.g. MH-04-DK-9182"
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded"
              />
            </div>
            <div className="lg:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Inspection Remarks</label>
              <input
                type="text"
                value={inspectionRemarks}
                onChange={(e) => setInspectionRemarks(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Challan Attachment Ref</label>
              <input
                type="text"
                value={attachmentText}
                onChange={(e) => setAttachmentText(e.target.value)}
                placeholder="e.g. GatePass_Scan.pdf"
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded"
              />
            </div>
          </div>

          {lines.length > 0 && (
            <div className="overflow-x-auto border border-slate-200 rounded-md">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">SKU / Product</th>
                    <th className="px-2 py-2 text-right font-medium">Ordered</th>
                    <th className="px-2 py-2 text-right font-medium">Prev Rec</th>
                    <th className="px-2 py-2 text-right font-medium w-24">Received</th>
                    <th className="px-2 py-2 text-right font-medium w-24">Accepted</th>
                    <th className="px-2 py-2 text-right font-medium w-20">Rejected</th>
                    <th className="px-2 py-2 text-right font-medium w-20">Damaged</th>
                    <th className="px-2 py-2 text-right font-medium">Shortage</th>
                    <th className="px-2 py-2 text-left font-medium">QC Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lines.map((l, idx) => {
                    const shortage = Math.max(0, l.orderedQty - (l.prevReceived + l.receivedQty));
                    return (
                      <tr key={l.productId}>
                        <td className="px-3 py-2">
                          <div className="font-mono font-medium text-slate-900">{l.sku}</div>
                          <div className="text-[11px] text-slate-500">{l.productName}</div>
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums">{l.orderedQty}</td>
                        <td className="px-2 py-2 text-right tabular-nums text-slate-500">{l.prevReceived}</td>
                        <td className="px-2 py-2">
                          <input
                            type="number"
                            min={0}
                            value={l.receivedQty}
                            onChange={(e) => {
                              const rec = Number(e.target.value);
                              setLines((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, receivedQty: rec, acceptedQty: Math.max(0, rec - row.rejectedQty - row.damagedQty) } : row
                                )
                              );
                            }}
                            className="w-full px-2 py-1 text-right border border-slate-200 rounded tabular-nums"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="number"
                            min={0}
                            max={l.receivedQty}
                            value={l.acceptedQty}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((row, i) => (i === idx ? { ...row, acceptedQty: Number(e.target.value) } : row))
                              )
                            }
                            className="w-full px-2 py-1 text-right border border-emerald-300 rounded tabular-nums"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="number"
                            min={0}
                            value={l.rejectedQty}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((row, i) => (i === idx ? { ...row, rejectedQty: Number(e.target.value) } : row))
                              )
                            }
                            className="w-full px-2 py-1 text-right border border-slate-200 rounded tabular-nums"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="number"
                            min={0}
                            value={l.damagedQty}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((row, i) => (i === idx ? { ...row, damagedQty: Number(e.target.value) } : row))
                              )
                            }
                            className="w-full px-2 py-1 text-right border border-slate-200 rounded tabular-nums"
                          />
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums text-amber-700 font-medium">{shortage}</td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            value={l.qcRemarks}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((row, i) => (i === idx ? { ...row, qcRemarks: e.target.value } : row))
                              )
                            }
                            className="w-full px-2 py-1 border border-slate-200 rounded"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="px-3 py-1.5 bg-slate-100 rounded-md">
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || lines.length === 0}
              className="px-4 py-1.5 font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-md"
            >
              {busy ? 'Posting GRN...' : 'Confirm & Post GRN'}
            </button>
          </div>
        </form>
      )}

      {/* GRN History Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs whitespace-nowrap">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-3 py-2.5 text-left font-medium">GRN Number</th>
                <th className="px-3 py-2.5 text-left font-medium">Receipt Date</th>
                <th className="px-3 py-2.5 text-left font-medium">PO Number</th>
                <th className="px-3 py-2.5 text-left font-medium">Vendor</th>
                <th className="px-3 py-2.5 text-left font-medium">Plant</th>
                <th className="px-3 py-2.5 text-right font-medium">Received</th>
                <th className="px-3 py-2.5 text-right font-medium">Accepted</th>
                <th className="px-3 py-2.5 text-right font-medium">Rej / Dmg</th>
                <th className="px-3 py-2.5 text-right font-medium">Shortage</th>
                <th className="px-3 py-2.5 text-left font-medium">Challan / Vehicle</th>
                <th className="px-3 py-2.5 text-left font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.grns.map((g) => (
                <tr key={g.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2.5 font-mono font-semibold text-slate-900">{g.grnNumber}</td>
                  <td className="px-3 py-2.5 tabular-nums text-slate-600">{formatDateIN(g.receiptDate)}</td>
                  <td className="px-3 py-2.5 font-mono">
                    <button type="button" onClick={() => onOpenPo(g.poId)} className="text-blue-600 hover:underline font-medium">
                      {g.poNumber}
                    </button>
                  </td>
                  <td className="px-3 py-2.5 text-slate-800 max-w-[190px] truncate">{g.vendorName}</td>
                  <td className="px-3 py-2.5 font-mono text-slate-700">{g.plantCode}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{g.totalReceivedQty}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums font-semibold text-emerald-700">{g.totalAcceptedQty}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-red-600">
                    {g.totalRejectedQty + g.totalDamagedQty}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-amber-700">{g.totalShortageQty}</td>
                  <td className="px-3 py-2.5 text-slate-600 font-mono text-[11px]">
                    {g.challanNumber || '—'} {g.vehicleNumber ? `· ${g.vehicleNumber}` : ''}
                  </td>
                  <td className="px-3 py-2.5"><StatusTag status={g.status} /></td>
                </tr>
              ))}
              {data.grns.length === 0 && (
                <tr>
                  <td colSpan={11} className="px-4 py-8 text-center text-slate-400">
                    No goods receipt notes recorded yet.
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
