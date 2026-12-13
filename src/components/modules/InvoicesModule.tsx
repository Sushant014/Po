import React, { useMemo, useState } from 'react';
import { Plus, CreditCard, AlertCircle, CheckCircle2, X } from 'lucide-react';
import { RoleCode, VendorInvoice } from '../../types/erp';
import {
  createVendorInvoice,
  ErpDataSnapshot,
  recordManualPayment,
  updateInvoicePaymentStatus,
} from '../../lib/erpService';
import { runThreeWayMatch } from '../../lib/procurementEngine';
import { formatDateIN, formatINR } from '../../lib/format';
import { StatusTag } from '../StatusIndicator';

interface InvoicesModuleProps {
  data: ErpDataSnapshot;
  activeRole: RoleCode;
  onOpenPo: (poId: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

export const InvoicesModule: React.FC<InvoicesModuleProps> = ({
  data,
  activeRole,
  onOpenPo,
  onRefresh,
  onToast,
}) => {
  const canManageAccounts = ['SUPER_ADMIN', 'ACCOUNTS'].includes(activeRole);

  const [showCreate, setShowCreate] = useState(false);
  const [selectedGrnId, setSelectedGrnId] = useState('');
  const [vendorInvoiceNo, setVendorInvoiceNo] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
  const [invLines, setInvLines] = useState<
    Array<{ productId: string; sku: string; productName: string; billedQty: number; billedRate: number; gstPct: number }>
  >([]);

  const [payTarget, setPayTarget] = useState<VendorInvoice | null>(null);
  const [payRef, setPayRef] = useState('');
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [payAmount, setPayAmount] = useState(0);
  const [payMode, setPayMode] = useState('NEFT');
  const [payRemarks, setPayRemarks] = useState('');
  const [busy, setBusy] = useState(false);

  const selectedGrn = data.grns.find((g) => g.id === selectedGrnId);
  const linkedPo = selectedGrn ? data.purchaseOrders.find((p) => p.id === selectedGrn.poId) : undefined;

  const selectGrn = (grnId: string) => {
    setSelectedGrnId(grnId);
    const grn = data.grns.find((g) => g.id === grnId);
    const po = grn ? data.purchaseOrders.find((p) => p.id === grn.poId) : undefined;
    if (!grn || !po) {
      setInvLines([]);
      return;
    }
    setInvLines(
      grn.items.map((gIt) => {
        const pIt = po.items.find((x) => x.productId === gIt.productId);
        return {
          productId: gIt.productId,
          sku: gIt.sku,
          productName: gIt.productName,
          billedQty: gIt.acceptedQty,
          billedRate: pIt?.unitPrice ?? 0,
          gstPct: pIt?.gstPct ?? 18,
        };
      })
    );
  };

  // Live 3-Way Match Preview
  const liveMatch = useMemo(() => {
    if (!selectedGrn || !linkedPo || invLines.length === 0) return null;
    const grnAccepted: Record<string, number> = {};
    selectedGrn.items.forEach((it) => {
      grnAccepted[it.productId] = (grnAccepted[it.productId] || 0) + it.acceptedQty;
    });
    const dup = data.invoices.some(
      (i) => i.vendorId === linkedPo.vendorId && i.vendorInvoiceNo.toLowerCase() === vendorInvoiceNo.trim().toLowerCase()
    );
    return runThreeWayMatch({
      poItems: linkedPo.items,
      grnAcceptedByProduct: grnAccepted,
      invoiceLines: invLines,
      duplicateInvoiceExists: dup,
    });
  }, [selectedGrn, linkedPo, invLines, vendorInvoiceNo, data.invoices]);

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGrn || !linkedPo || !vendorInvoiceNo.trim()) {
      onToast('Select a GRN and enter the Vendor Invoice Number.', 'error');
      return;
    }
    setBusy(true);
    try {
      await createVendorInvoice({
        po: linkedPo,
        grn: selectedGrn,
        vendorInvoiceNo,
        invoiceDate,
        dueDate,
        lines: invLines,
        existingInvoices: data.invoices,
        activeRole,
      });
      setShowCreate(false);
      setVendorInvoiceNo('');
      await onRefresh();
      onToast('Vendor invoice recorded and 3-Way Match executed.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to log invoice.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget || !payRef.trim() || payAmount <= 0) return;
    setBusy(true);
    try {
      await recordManualPayment({
        invoice: payTarget,
        paymentRef: payRef,
        paymentDate: payDate,
        amountPaid: payAmount,
        paymentMode: payMode,
        remarks: payRemarks,
        activeRole,
      });
      setPayTarget(null);
      setPayRef('');
      setPayRemarks('');
      await onRefresh();
      onToast(`Payment reference ${payRef} logged on ${payTarget.internalRef}.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to record payment.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (inv: VendorInvoice, next: VendorInvoice['paymentStatus']) => {
    setBusy(true);
    try {
      await updateInvoicePaymentStatus(inv, next, activeRole);
      await onRefresh();
      onToast(`${inv.internalRef} payment status set to ${next.replaceAll('_', ' ')}.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Status update failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Vendor Invoices & 3-Way Match Verification</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Automated PO vs GRN vs Invoice verification · Manual UTR payment ledger (no automated bank disbursement)
          </p>
        </div>
        {canManageAccounts && (
          <button
            type="button"
            onClick={() => {
              if (!showCreate && data.grns[0]) selectGrn(data.grns[0].id);
              setShowCreate((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" /> Log Vendor Invoice
          </button>
        )}
      </div>

      {showCreate && (
        <form onSubmit={handleCreateInvoice} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs">
          <h2 className="text-sm font-semibold text-slate-900">Log Vendor Tax Invoice & Run 3-Way Match</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="lg:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Linked GRN / PO *</label>
              <select value={selectedGrnId} onChange={(e) => selectGrn(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white">
                <option value="">Select GRN...</option>
                {data.grns.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.grnNumber} · {g.poNumber} · {g.vendorName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Vendor Invoice No. *</label>
              <input required type="text" value={vendorInvoiceNo} onChange={(e) => setVendorInvoiceNo(e.target.value)} placeholder="e.g. VINV/26-27/812" className="w-full px-2.5 py-1.5 border border-slate-200 rounded font-mono" />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Inv Date</label>
                <input type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} className="w-full px-1.5 py-1.5 border border-slate-200 rounded" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Due Date</label>
                <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="w-full px-1.5 py-1.5 border border-slate-200 rounded" />
              </div>
            </div>
          </div>

          {invLines.length > 0 && (
            <div className="overflow-x-auto border border-slate-200 rounded">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2 text-left">SKU / Item</th>
                    <th className="px-2 py-2 text-right w-28">Billed Qty</th>
                    <th className="px-2 py-2 text-right w-28">Billed Rate (₹)</th>
                    <th className="px-2 py-2 text-right w-24">GST %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {invLines.map((l, idx) => (
                    <tr key={l.productId}>
                      <td className="px-3 py-1.5">
                        <span className="font-mono font-medium">{l.sku}</span> · {l.productName}
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="number"
                          min={0}
                          value={l.billedQty}
                          onChange={(e) =>
                            setInvLines((prev) => prev.map((r, i) => (i === idx ? { ...r, billedQty: Number(e.target.value) } : r)))
                          }
                          className="w-full px-2 py-1 text-right border border-slate-200 rounded tabular-nums"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={l.billedRate}
                          onChange={(e) =>
                            setInvLines((prev) => prev.map((r, i) => (i === idx ? { ...r, billedRate: Number(e.target.value) } : r)))
                          }
                          className="w-full px-2 py-1 text-right border border-slate-200 rounded tabular-nums"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <select
                          value={l.gstPct}
                          onChange={(e) =>
                            setInvLines((prev) => prev.map((r, i) => (i === idx ? { ...r, gstPct: Number(e.target.value) } : r)))
                          }
                          className="w-full px-1.5 py-1 border border-slate-200 rounded bg-white"
                        >
                          {[0, 5, 12, 18, 28].map((r) => <option key={r} value={r}>{r}%</option>)}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {liveMatch && (
            <div
              className={`p-3 rounded-md border ${
                liveMatch.status === 'MATCHED'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              <div className="flex items-center gap-2 font-semibold">
                {liveMatch.status === 'MATCHED' ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : (
                  <AlertCircle className="w-4 h-4" />
                )}
                3-Way Match Result: {liveMatch.status.replaceAll('_', ' ')}
              </div>
              {liveMatch.discrepancies.length > 0 && (
                <ul className="mt-1.5 list-disc list-inside space-y-0.5 text-[11px]">
                  {liveMatch.discrepancies.map((d, i) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowCreate(false)} className="px-3 py-1.5 bg-slate-100 rounded-md">Cancel</button>
            <button type="submit" disabled={busy || invLines.length === 0} className="px-4 py-1.5 font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md">
              Record Invoice
            </button>
          </div>
        </form>
      )}

      {/* Invoices Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs whitespace-nowrap">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-3 py-2.5 text-left font-medium">Internal Ref / Vendor Inv</th>
                <th className="px-3 py-2.5 text-left font-medium">Vendor</th>
                <th className="px-3 py-2.5 text-left font-medium">PO / GRN</th>
                <th className="px-3 py-2.5 text-left font-medium">Inv / Due Date</th>
                <th className="px-3 py-2.5 text-right font-medium">Total</th>
                <th className="px-3 py-2.5 text-right font-medium">Paid / Bal</th>
                <th className="px-3 py-2.5 text-left font-medium">3-Way Match</th>
                <th className="px-3 py-2.5 text-left font-medium">Payment Status</th>
                {canManageAccounts && <th className="px-3 py-2.5 text-right font-medium">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.invoices.map((inv) => {
                const bal = Math.max(0, inv.totalAmount - inv.paidAmount);
                return (
                  <tr key={inv.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-mono">
                      <div className="font-semibold text-slate-900">{inv.internalRef}</div>
                      <div className="text-[11px] text-slate-500">{inv.vendorInvoiceNo}</div>
                    </td>
                    <td className="px-3 py-2.5 text-slate-800 max-w-[180px] truncate">{inv.vendorName}</td>
                    <td className="px-3 py-2.5 font-mono">
                      <button type="button" onClick={() => onOpenPo(inv.poId)} className="text-blue-600 hover:underline">
                        {inv.poNumber}
                      </button>
                      <div className="text-[10px] text-slate-400">{inv.grnNumber}</div>
                    </td>
                    <td className="px-3 py-2.5 tabular-nums text-slate-600">
                      <div>{formatDateIN(inv.invoiceDate)}</div>
                      <div className="text-[10px] text-slate-400">Due: {formatDateIN(inv.dueDate)}</div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-slate-900">
                      {formatINR(inv.totalAmount)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      <div className="text-emerald-700">{formatINR(inv.paidAmount)}</div>
                      <div className="text-[10px] text-slate-500">Bal: {formatINR(bal)}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusTag status={inv.matchStatus} />
                      {inv.matchDiscrepancies.length > 0 && (
                        <div className="text-[10px] text-red-600 max-w-[210px] truncate mt-0.5" title={inv.matchDiscrepancies.join(' | ')}>
                          {inv.matchDiscrepancies[0]}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      {canManageAccounts && inv.paymentStatus !== 'PAID' ? (
                        <select
                          value={inv.paymentStatus}
                          onChange={(e) => handleStatusChange(inv, e.target.value as VendorInvoice['paymentStatus'])}
                          className="px-2 py-1 border border-slate-200 rounded bg-white text-[11px]"
                        >
                          <option value="PENDING">Pending</option>
                          <option value="UNDER_VERIFICATION">Under Verification</option>
                          <option value="APPROVED">Approved</option>
                          <option value="ON_HOLD">On Hold</option>
                        </select>
                      ) : (
                        <StatusTag status={inv.paymentStatus} />
                      )}
                    </td>
                    {canManageAccounts && (
                      <td className="px-3 py-2.5 text-right">
                        {bal > 0.01 && inv.paymentStatus !== 'ON_HOLD' && (
                          <button
                            type="button"
                            onClick={() => {
                              setPayTarget(inv);
                              setPayAmount(bal);
                              setPayRef(`UTR-HDFC${Date.now().toString().slice(-8)}`);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded whitespace-nowrap"
                          >
                            <CreditCard className="w-3 h-3" /> Log UTR
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
              {data.invoices.length === 0 && (
                <tr><td colSpan={9} className="px-4 py-8 text-center text-slate-400">No vendor invoices logged.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Payment Ledger */}
      {data.payments.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">Recorded Payment Ledger ({data.payments.length})</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs whitespace-nowrap">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Payment Date</th>
                  <th className="px-3 py-2 text-left font-medium">Invoice Ref</th>
                  <th className="px-3 py-2 text-left font-medium">Vendor</th>
                  <th className="px-3 py-2 text-left font-medium">UTR / Reference</th>
                  <th className="px-3 py-2 text-left font-medium">Mode</th>
                  <th className="px-3 py-2 text-right font-medium">Amount Paid</th>
                  <th className="px-3 py-2 text-left font-medium">Logged By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-3 py-2 tabular-nums">{formatDateIN(p.paymentDate)}</td>
                    <td className="px-3 py-2 font-mono">{p.internalRef}</td>
                    <td className="px-3 py-2">{p.vendorName}</td>
                    <td className="px-3 py-2 font-mono text-slate-800">{p.paymentRef}</td>
                    <td className="px-3 py-2">{p.paymentMode}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums text-emerald-700">{formatINR(p.amountPaid)}</td>
                    <td className="px-3 py-2 text-slate-600">{p.recordedByName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Manual UTR Payment Modal */}
      {payTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleRecordPayment} className="bg-white rounded-lg max-w-md w-full p-5 space-y-3.5 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <h3 className="text-sm font-semibold text-slate-900">Log Manual Payment · {payTarget.internalRef}</h3>
              <button type="button" onClick={() => setPayTarget(null)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded p-2">
              Records external bank transfer reference (NEFT/RTGS/Cheque) for audit tracking. Does not execute live bank payouts.
            </p>
            <div>
              <label className="block font-medium text-slate-700 mb-1">UTR / Bank Reference *</label>
              <input required type="text" value={payRef} onChange={(e) => setPayRef(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-200 rounded font-mono" />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Amount Paid (₹) *</label>
                <input required type="number" min={0.01} step="0.01" value={payAmount} onChange={(e) => setPayAmount(Number(e.target.value))} className="w-full px-2.5 py-1.5 border border-slate-200 rounded tabular-nums" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Mode</label>
                <select value={payMode} onChange={(e) => setPayMode(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white">
                  <option value="NEFT">NEFT</option>
                  <option value="RTGS">RTGS</option>
                  <option value="IMPS">IMPS</option>
                  <option value="CHEQUE">Cheque</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Payment Date</label>
              <input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-200 rounded" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Remarks</label>
              <input type="text" value={payRemarks} onChange={(e) => setPayRemarks(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-200 rounded" />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setPayTarget(null)} className="px-3 py-1.5 bg-slate-100 rounded-md">Cancel</button>
              <button type="submit" disabled={busy} className="px-3.5 py-1.5 font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-md">Record Payment</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
