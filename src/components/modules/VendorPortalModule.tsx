import React, { useMemo, useState } from 'react';
import {
  Building2,
  FileText,
  Truck,
  ReceiptText,
  Download,
  Eye,
  Plus,
  Edit3,
  X,
  CheckCircle2,
  AlertCircle,
  Search,
  Package,
} from 'lucide-react';
import { PoTrackingEntry, PurchaseOrder, RoleCode } from '../../types/erp';
import {
  createVendorInvoice,
  ErpDataSnapshot,
  vendorUpdateTrackingDelivery,
} from '../../lib/erpService';
import { computeTrackingStatus, runThreeWayMatch } from '../../lib/procurementEngine';
import { downloadPurchaseOrderPDF } from '../../lib/exports';
import { formatDateIN, formatINR, formatNumberIN } from '../../lib/format';
import { StatusTag } from '../StatusIndicator';

interface VendorPortalModuleProps {
  data: ErpDataSnapshot;
  activeRole: RoleCode;
  isAdminPreview: boolean;
  selectedVendorId: string;
  onChangePreviewVendorId: (vendorId: string) => void;
  globalSearch: string;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

type PortalTab = 'orders' | 'delivery' | 'invoices';

export const VendorPortalModule: React.FC<VendorPortalModuleProps> = ({
  data,
  activeRole,
  isAdminPreview,
  selectedVendorId,
  onChangePreviewVendorId,
  globalSearch,
  onRefresh,
  onToast,
}) => {
  const [tab, setTab] = useState<PortalTab>('orders');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // PO Detail Modal
  const [viewingPo, setViewingPo] = useState<PurchaseOrder | null>(null);

  // Delivery Update Modal
  const [editingTracking, setEditingTracking] = useState<PoTrackingEntry | null>(null);
  const [trackForm, setTrackForm] = useState({
    deliveryDate: '',
    appDate: '',
    remarks: '',
    manualDelayFlag: false,
  });

  // Invoice Submission Drawer/Panel
  const [showInvoiceForm, setShowInvoiceForm] = useState(false);
  const [selectedGrnId, setSelectedGrnId] = useState('');
  const [vendorInvoiceNo, setVendorInvoiceNo] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState(
    new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
  );
  const [invLines, setInvLines] = useState<
    Array<{
      productId: string;
      sku: string;
      productName: string;
      billedQty: number;
      billedRate: number;
      gstPct: number;
    }>
  >([]);
  const [busy, setBusy] = useState(false);

  const activeVendor = useMemo(() => {
    if (selectedVendorId) {
      const found = data.vendors.find((v) => v.id === selectedVendorId);
      if (found) return found;
    }
    return data.vendors[0] || null;
  }, [data.vendors, selectedVendorId]);

  const effectiveSearch = (search || globalSearch).trim().toLowerCase();

  // Strictly scope all portal records to the active supplier
  const vendorPos = useMemo(() => {
    if (!activeVendor) return [];
    return data.purchaseOrders
      .filter((po) => po.vendorId === activeVendor.id && po.approvalStatus === 'APPROVED')
      .sort((a, b) => b.poDate.localeCompare(a.poDate));
  }, [data.purchaseOrders, activeVendor]);

  const vendorPoIdSet = useMemo(() => new Set(vendorPos.map((p) => p.id)), [vendorPos]);

  const vendorTracking = useMemo(() => {
    if (!activeVendor) return [];
    return data.poTracking.filter(
      (t) =>
        t.vendorId === activeVendor.id ||
        vendorPoIdSet.has(t.poId) ||
        t.vendorSupplyingPlant.includes(activeVendor.vendorCode)
    );
  }, [data.poTracking, activeVendor, vendorPoIdSet]);

  const vendorGrns = useMemo(() => {
    if (!activeVendor) return [];
    return data.grns
      .filter((g) => g.vendorId === activeVendor.id)
      .sort((a, b) => b.receiptDate.localeCompare(a.receiptDate));
  }, [data.grns, activeVendor]);

  const vendorInvoices = useMemo(() => {
    if (!activeVendor) return [];
    return data.invoices
      .filter((inv) => inv.vendorId === activeVendor.id)
      .sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate));
  }, [data.invoices, activeVendor]);

  // Filtered views
  const filteredPos = useMemo(() => {
    return vendorPos.filter((po) => {
      if (statusFilter !== 'ALL' && po.deliveryStatus !== statusFilter) return false;
      if (!effectiveSearch) return true;
      return (
        po.poNumber.toLowerCase().includes(effectiveSearch) ||
        po.plantCode.toLowerCase().includes(effectiveSearch) ||
        po.locationName.toLowerCase().includes(effectiveSearch) ||
        po.categorySummary.toLowerCase().includes(effectiveSearch)
      );
    });
  }, [vendorPos, statusFilter, effectiveSearch]);

  const filteredTracking = useMemo(() => {
    return vendorTracking.filter((t) => {
      if (!effectiveSearch) return true;
      return (
        t.poNumber.toLowerCase().includes(effectiveSearch) ||
        t.sku.toLowerCase().includes(effectiveSearch) ||
        t.shortText.toLowerCase().includes(effectiveSearch) ||
        t.plantReceiving.toLowerCase().includes(effectiveSearch)
      );
    });
  }, [vendorTracking, effectiveSearch]);

  const filteredInvoices = useMemo(() => {
    return vendorInvoices.filter((inv) => {
      if (!effectiveSearch) return true;
      return (
        inv.internalRef.toLowerCase().includes(effectiveSearch) ||
        inv.vendorInvoiceNo.toLowerCase().includes(effectiveSearch) ||
        inv.poNumber.toLowerCase().includes(effectiveSearch) ||
        inv.grnNumber.toLowerCase().includes(effectiveSearch)
      );
    });
  }, [vendorInvoices, effectiveSearch]);

  // Supplier KPIs
  const totalPoValue = vendorPos.reduce((acc, p) => acc + p.totalPoValue, 0);
  const pendingUnits = vendorTracking.reduce(
    (acc, t) => acc + Math.max(0, t.stillToBeDelivered),
    0
  );
  const delayedLines = vendorTracking.filter((t) => {
    const s = computeTrackingStatus(t);
    return s === 'Delayed' || s === 'Overdue';
  }).length;
  const totalInvoiced = vendorInvoices.reduce((acc, i) => acc + i.totalAmount, 0);
  const totalPaid = vendorInvoices.reduce((acc, i) => acc + i.paidAmount, 0);

  // Invoice submission helpers
  const selectedGrn = vendorGrns.find((g) => g.id === selectedGrnId);
  const linkedPo = selectedGrn
    ? vendorPos.find((p) => p.id === selectedGrn.poId) ||
      data.purchaseOrders.find((p) => p.id === selectedGrn.poId)
    : undefined;

  const selectGrnForInvoice = (grnId: string) => {
    setSelectedGrnId(grnId);
    const grn = vendorGrns.find((g) => g.id === grnId);
    const po = grn
      ? vendorPos.find((p) => p.id === grn.poId) ||
        data.purchaseOrders.find((p) => p.id === grn.poId)
      : undefined;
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

  const liveMatch = useMemo(() => {
    if (!selectedGrn || !linkedPo || invLines.length === 0) return null;
    const grnAccepted: Record<string, number> = {};
    selectedGrn.items.forEach((it) => {
      grnAccepted[it.productId] = (grnAccepted[it.productId] || 0) + it.acceptedQty;
    });
    const dup = vendorInvoices.some(
      (i) => i.vendorInvoiceNo.toLowerCase() === vendorInvoiceNo.trim().toLowerCase()
    );
    return runThreeWayMatch({
      poItems: linkedPo.items,
      grnAcceptedByProduct: grnAccepted,
      invoiceLines: invLines,
      duplicateInvoiceExists: dup,
    });
  }, [selectedGrn, linkedPo, invLines, vendorInvoiceNo, vendorInvoices]);

  const invoicePreviewTotal = useMemo(() => {
    return invLines.reduce((acc, l) => {
      const taxable = l.billedQty * l.billedRate;
      return acc + taxable + (taxable * l.gstPct) / 100;
    }, 0);
  }, [invLines]);

  const openTrackingEdit = (entry: PoTrackingEntry) => {
    setEditingTracking(entry);
    setTrackForm({
      deliveryDate: entry.deliveryDate || new Date().toISOString().slice(0, 10),
      appDate: entry.appDate || '',
      remarks: entry.remarks || '',
      manualDelayFlag: Boolean(entry.manualDelayFlag),
    });
  };

  const handleSaveTrackingUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTracking) return;
    setBusy(true);
    try {
      await vendorUpdateTrackingDelivery(editingTracking, trackForm);
      setEditingTracking(null);
      await onRefresh();
      onToast(
        `Delivery tracking updated for ${editingTracking.poNumber} (${editingTracking.sku}).`,
        'success'
      );
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Unable to update delivery tracking status.',
        'error'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGrn || !linkedPo || !vendorInvoiceNo.trim()) {
      onToast('Select a received GRN and enter your Tax Invoice Number.', 'error');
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
        existingInvoices: vendorInvoices,
        activeRole: activeRole === 'VENDOR' ? 'VENDOR' : 'VENDOR',
      });
      setShowInvoiceForm(false);
      setVendorInvoiceNo('');
      setSelectedGrnId('');
      setInvLines([]);
      await onRefresh();
      onToast(
        `Invoice ${vendorInvoiceNo.trim()} submitted to BharatiRetail Accounts for verification.`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to submit vendor invoice.', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!activeVendor) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-10 text-center space-y-2">
        <Building2 className="w-8 h-8 text-slate-400 mx-auto" />
        <h2 className="text-base font-semibold text-slate-900">No Supplier Account Linked</h2>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          {isAdminPreview
            ? 'Load the demonstration dataset or add a supplier in Vendor Master to preview the Vendor Portal.'
            : 'Your user profile is not yet linked to a registered Vendor Master account. Contact the BharatiRetail Super Admin to assign your Vendor ID.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Supplier Header & Admin Switcher */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 lg:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-[#0F172A] text-white flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-semibold text-slate-900 truncate">
                {activeVendor.companyName}
              </h1>
              <span className="text-[11px] font-mono text-slate-600 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                {activeVendor.vendorCode}
              </span>
              <StatusTag status={activeVendor.status} />
            </div>
            <p className="text-xs text-slate-500 mt-1">
              GSTIN: <span className="font-mono text-slate-700">{activeVendor.gstin}</span> ·{' '}
              {activeVendor.city}, {activeVendor.state} · Payment Terms:{' '}
              <span className="text-slate-700 font-medium">{activeVendor.paymentTerms}</span>
            </p>
          </div>
        </div>

        {isAdminPreview && data.vendors.length > 0 && (
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-md px-3 py-2 text-xs">
            <span className="text-slate-500 font-medium whitespace-nowrap">Preview Supplier:</span>
            <select
              value={activeVendor.id}
              onChange={(e) => {
                onChangePreviewVendorId(e.target.value);
                setShowInvoiceForm(false);
                setSelectedGrnId('');
              }}
              aria-label="Select supplier to preview in Vendor Portal"
              className="bg-white border border-slate-200 rounded px-2 py-1 text-xs font-medium text-slate-800 focus:outline-none focus:border-blue-500"
            >
              {data.vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.companyName} ({v.vendorCode})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Supplier KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
            Issued Purchase Orders
          </p>
          <p className="text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
            {formatNumberIN(vendorPos.length)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Approved & released for fulfillment
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
            Active PO Order Value
          </p>
          <p className="text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
            {formatINR(totalPoValue)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Incl. applicable GST & freight
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
            Pending Units to Deliver
          </p>
          <p className="text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
            {formatNumberIN(pendingUnits)}
          </p>
          <p className={`text-[11px] mt-1 ${delayedLines > 0 ? 'text-red-600 font-medium' : 'text-slate-500'}`}>
            {delayedLines > 0
              ? `${delayedLines} schedule line(s) delayed or overdue`
              : 'All dispatch schedules on track'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
            Invoiced / Settled
          </p>
          <p className="text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
            {formatINR(totalInvoiced)}
          </p>
          <p className="text-[11px] text-emerald-700 mt-1 tabular-nums">
            Paid: {formatINR(totalPaid)} · {vendorInvoices.length} invoice(s)
          </p>
        </div>
      </div>

      {/* Navigation Tabs & Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('orders')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border transition-colors ${
              tab === 'orders'
                ? 'bg-[#0F172A] text-white border-[#0F172A]'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Issued Purchase Orders ({vendorPos.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('delivery')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border transition-colors ${
              tab === 'delivery'
                ? 'bg-[#0F172A] text-white border-[#0F172A]'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Truck className="w-3.5 h-3.5" />
            Delivery Tracking ({vendorTracking.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('invoices')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border transition-colors ${
              tab === 'invoices'
                ? 'bg-[#0F172A] text-white border-[#0F172A]'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <ReceiptText className="w-3.5 h-3.5" />
            Invoices & Payments ({vendorInvoices.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter PO, SKU, GRN or Invoice..."
              className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md w-56 focus:outline-none focus:border-blue-500"
            />
          </div>

          {tab === 'orders' && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-700 focus:outline-none focus:border-blue-500"
            >
              <option value="ALL">All Delivery Statuses</option>
              <option value="NOT_YET_DISPATCHED">Not Yet Dispatched</option>
              <option value="SCHEDULED">Scheduled</option>
              <option value="DISPATCHED">Dispatched</option>
              <option value="PARTIALLY_DELIVERED">Partially Delivered</option>
              <option value="FULLY_DELIVERED">Fully Delivered</option>
              <option value="DELAYED">Delayed</option>
              <option value="OVERDUE">Overdue</option>
            </select>
          )}

          {tab === 'invoices' && (
            <button
              type="button"
              onClick={() => {
                if (!showInvoiceForm && vendorGrns[0]) {
                  selectGrnForInvoice(vendorGrns[0].id);
                }
                setShowInvoiceForm((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              {showInvoiceForm ? 'Close Form' : 'Submit Tax Invoice'}
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: ISSUED PURCHASE ORDERS */}
      {tab === 'orders' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs whitespace-nowrap">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-3.5 py-2.5 text-left font-medium">PO Number</th>
                  <th className="px-3.5 py-2.5 text-left font-medium">PO Date</th>
                  <th className="px-3.5 py-2.5 text-left font-medium">Receiving Plant / DC</th>
                  <th className="px-3.5 py-2.5 text-left font-medium">Category</th>
                  <th className="px-3.5 py-2.5 text-right font-medium">Total Qty</th>
                  <th className="px-3.5 py-2.5 text-right font-medium">Taxable Amt</th>
                  <th className="px-3.5 py-2.5 text-right font-medium">Total PO Value</th>
                  <th className="px-3.5 py-2.5 text-left font-medium">Expected Delivery</th>
                  <th className="px-3.5 py-2.5 text-left font-medium">Delivery Status</th>
                  <th className="px-3.5 py-2.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPos.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-10 text-center text-slate-400">
                      No approved purchase orders found for {activeVendor.companyName}.
                    </td>
                  </tr>
                ) : (
                  filteredPos.map((po) => (
                    <tr key={po.id} className="hover:bg-slate-50/80">
                      <td className="px-3.5 py-2.5 font-mono font-semibold text-blue-700">
                        <button
                          type="button"
                          onClick={() => setViewingPo(po)}
                          className="hover:underline"
                        >
                          {po.poNumber}
                        </button>
                      </td>
                      <td className="px-3.5 py-2.5 tabular-nums text-slate-600">
                        {formatDateIN(po.poDate)}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span className="font-mono text-slate-700 mr-1.5">{po.plantCode}</span>
                        <span className="text-slate-600">{po.locationName}</span>
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-600 max-w-[180px] truncate">
                        {po.categorySummary}
                      </td>
                      <td className="px-3.5 py-2.5 text-right tabular-nums font-medium text-slate-800">
                        {formatNumberIN(po.totalQty)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right tabular-nums text-slate-600">
                        {formatINR(po.taxableAmount)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right tabular-nums font-semibold text-slate-900">
                        {formatINR(po.totalPoValue)}
                      </td>
                      <td className="px-3.5 py-2.5 tabular-nums text-slate-600">
                        {formatDateIN(po.expectedDeliveryDate)}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <StatusTag status={po.deliveryStatus} />
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setViewingPo(po)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                          >
                            <Eye className="w-3 h-3" /> View
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadPurchaseOrderPDF(po)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded"
                          >
                            <Download className="w-3 h-3" /> PDF
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: DELIVERY TRACKING STATUS */}
      {tab === 'delivery' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50/70">
            <p className="text-xs text-slate-600">
              Update scheduled dispatch dates, dock appointment dates, transporter remarks, or flag shipment delays directly into BharatiRetail&apos;s PO Tracking Register.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs whitespace-nowrap">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-3.5 py-2.5 text-left font-medium">PO Number</th>
                  <th className="px-3.5 py-2.5 text-left font-medium">Plant</th>
                  <th className="px-3.5 py-2.5 text-left font-medium">SKU / Item</th>
                  <th className="px-3.5 py-2.5 text-right font-medium">Scheduled</th>
                  <th className="px-3.5 py-2.5 text-right font-medium">Received</th>
                  <th className="px-3.5 py-2.5 text-right font-medium">Pending</th>
                  <th className="px-3.5 py-2.5 text-left font-medium">Delivery Date</th>
                  <th className="px-3.5 py-2.5 text-left font-medium">Dock App. Date</th>
                  <th className="px-3.5 py-2.5 text-left font-medium">Status</th>
                  <th className="px-3.5 py-2.5 text-left font-medium">Dispatch / LR Remarks</th>
                  <th className="px-3.5 py-2.5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTracking.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="px-4 py-10 text-center text-slate-400">
                      No delivery schedule lines found for {activeVendor.companyName}.
                    </td>
                  </tr>
                ) : (
                  filteredTracking.map((entry) => {
                    const liveStatus = computeTrackingStatus(entry);
                    const isClosed = entry.stillToBeDelivered <= 0;
                    return (
                      <tr key={entry.id} className="hover:bg-slate-50/80">
                        <td className="px-3.5 py-2.5 font-mono font-semibold text-slate-900">
                          {entry.poNumber}
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-slate-600">
                          {entry.plantReceiving}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <div className="font-medium text-slate-900 max-w-[220px] truncate">
                            {entry.shortText}
                          </div>
                          <div className="text-[11px] font-mono text-slate-400">{entry.sku}</div>
                        </td>
                        <td className="px-3.5 py-2.5 text-right tabular-nums text-slate-700">
                          {formatNumberIN(entry.scheduledQty)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right tabular-nums text-emerald-700 font-medium">
                          {formatNumberIN(entry.receivedQty)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right tabular-nums font-semibold text-slate-900">
                          {formatNumberIN(entry.stillToBeDelivered)}
                        </td>
                        <td className="px-3.5 py-2.5 tabular-nums text-slate-700">
                          {formatDateIN(entry.deliveryDate)}
                        </td>
                        <td className="px-3.5 py-2.5 tabular-nums text-slate-600">
                          {entry.appDate ? formatDateIN(entry.appDate) : '—'}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <StatusTag status={liveStatus} />
                        </td>
                        <td className="px-3.5 py-2.5 text-slate-600 max-w-[200px] truncate">
                          {entry.remarks || '—'}
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          <button
                            type="button"
                            disabled={isClosed}
                            onClick={() => openTrackingEdit(entry)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 disabled:opacity-40 disabled:cursor-not-allowed rounded"
                          >
                            <Edit3 className="w-3 h-3" /> Update Delivery
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: INVOICES & PAYMENTS */}
      {tab === 'invoices' && (
        <div className="space-y-4">
          {showInvoiceForm && (
            <form
              onSubmit={handleSubmitInvoice}
              className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs"
            >
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Submit Vendor Tax Invoice
                  </h2>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Select a received GRN to run automated 3-Way Match validation before routing to BharatiRetail Accounts.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowInvoiceForm(false)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {vendorGrns.length === 0 ? (
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-md text-amber-900">
                  No Goods Receipt Notes (GRNs) have been recorded for {activeVendor.companyName} yet. Invoices can be submitted once the warehouse verifies delivery via GRN.
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="lg:col-span-2">
                      <label className="block font-medium text-slate-700 mb-1">
                        Received GRN / Linked PO *
                      </label>
                      <select
                        required
                        value={selectedGrnId}
                        onChange={(e) => selectGrnForInvoice(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white"
                      >
                        <option value="">Select received GRN...</option>
                        {vendorGrns.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.grnNumber} · {g.poNumber} · {g.plantCode} ({formatDateIN(g.receiptDate)})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Your Tax Invoice No. *
                      </label>
                      <input
                        required
                        type="text"
                        value={vendorInvoiceNo}
                        onChange={(e) => setVendorInvoiceNo(e.target.value)}
                        placeholder="e.g. GST/26-27/0419"
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded font-mono"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Invoice Date *
                        </label>
                        <input
                          required
                          type="date"
                          value={invoiceDate}
                          onChange={(e) => setInvoiceDate(e.target.value)}
                          className="w-full px-2 py-1.5 border border-slate-200 rounded"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Due Date *
                        </label>
                        <input
                          required
                          type="date"
                          value={dueDate}
                          onChange={(e) => setDueDate(e.target.value)}
                          className="w-full px-2 py-1.5 border border-slate-200 rounded"
                        />
                      </div>
                    </div>
                  </div>

                  {invLines.length > 0 && (
                    <div className="overflow-x-auto border border-slate-200 rounded-md">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                          <tr>
                            <th className="px-3 py-2 text-left font-medium">SKU / Item</th>
                            <th className="px-3 py-2 text-right font-medium">Billed Qty</th>
                            <th className="px-3 py-2 text-right font-medium">Unit Rate (₹)</th>
                            <th className="px-3 py-2 text-right font-medium">GST %</th>
                            <th className="px-3 py-2 text-right font-medium">Line Total (₹)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {invLines.map((line, idx) => {
                            const taxable = line.billedQty * line.billedRate;
                            const total = taxable + (taxable * line.gstPct) / 100;
                            return (
                              <tr key={line.productId}>
                                <td className="px-3 py-2">
                                  <span className="font-mono text-slate-500 mr-1.5">{line.sku}</span>
                                  <span className="font-medium text-slate-800">{line.productName}</span>
                                </td>
                                <td className="px-3 py-2 text-right">
                                  <input
                                    type="number"
                                    min={0}
                                    value={line.billedQty}
                                    onChange={(e) => {
                                      const val = Math.max(0, Number(e.target.value));
                                      setInvLines((prev) =>
                                        prev.map((x, i) => (i === idx ? { ...x, billedQty: val } : x))
                                      );
                                    }}
                                    className="w-20 px-2 py-1 border border-slate-200 rounded text-right tabular-nums"
                                  />
                                </td>
                                <td className="px-3 py-2 text-right">
                                  <input
                                    type="number"
                                    min={0}
                                    step="0.01"
                                    value={line.billedRate}
                                    onChange={(e) => {
                                      const val = Math.max(0, Number(e.target.value));
                                      setInvLines((prev) =>
                                        prev.map((x, i) => (i === idx ? { ...x, billedRate: val } : x))
                                      );
                                    }}
                                    className="w-24 px-2 py-1 border border-slate-200 rounded text-right tabular-nums"
                                  />
                                </td>
                                <td className="px-3 py-2 text-right">
                                  <select
                                    value={line.gstPct}
                                    onChange={(e) => {
                                      const val = Number(e.target.value);
                                      setInvLines((prev) =>
                                        prev.map((x, i) => (i === idx ? { ...x, gstPct: val } : x))
                                      );
                                    }}
                                    className="px-2 py-1 border border-slate-200 rounded bg-white tabular-nums"
                                  >
                                    {[0, 5, 12, 18, 28].map((r) => (
                                      <option key={r} value={r}>
                                        {r}%
                                      </option>
                                    ))}
                                  </select>
                                </td>
                                <td className="px-3 py-2 text-right font-semibold tabular-nums text-slate-900">
                                  {formatINR(total)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {liveMatch && (
                    <div
                      className={`p-3 rounded-md border flex items-start gap-2.5 ${
                        liveMatch.status === 'MATCHED'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : 'bg-amber-50 border-amber-200 text-amber-900'
                      }`}
                    >
                      {liveMatch.status === 'MATCHED' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      )}
                      <div className="space-y-1">
                        <p className="font-semibold">
                          Pre-Submission 3-Way Match: {liveMatch.status.replaceAll('_', ' ')}
                        </p>
                        {liveMatch.discrepancies.length > 0 ? (
                          <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                            {liveMatch.discrepancies.map((d, i) => (
                              <li key={i}>{d}</li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-[11px]">
                            Billed quantities, unit rates, and GST slabs match the approved PO &amp; GRN. Invoice will enter Accounts Verification immediately.
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
                    <div className="text-xs text-slate-600">
                      Estimated Invoice Total:{' '}
                      <span className="font-semibold text-slate-900 tabular-nums text-sm">
                        {formatINR(invoicePreviewTotal)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowInvoiceForm(false)}
                        className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md font-medium"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={busy || !selectedGrn || invLines.length === 0}
                        className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-md font-medium"
                      >
                        {busy ? 'Submitting...' : 'Submit Invoice to Accounts'}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </form>
          )}

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs whitespace-nowrap">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-3.5 py-2.5 text-left font-medium">Internal Ref</th>
                    <th className="px-3.5 py-2.5 text-left font-medium">Vendor Invoice #</th>
                    <th className="px-3.5 py-2.5 text-left font-medium">PO / GRN</th>
                    <th className="px-3.5 py-2.5 text-left font-medium">Invoice / Due Date</th>
                    <th className="px-3.5 py-2.5 text-right font-medium">Invoice Total</th>
                    <th className="px-3.5 py-2.5 text-right font-medium">Paid Amount</th>
                    <th className="px-3.5 py-2.5 text-right font-medium">Balance Due</th>
                    <th className="px-3.5 py-2.5 text-left font-medium">3-Way Match</th>
                    <th className="px-3.5 py-2.5 text-left font-medium">Payment Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredInvoices.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-10 text-center text-slate-400">
                        No invoices submitted yet for {activeVendor.companyName}.
                      </td>
                    </tr>
                  ) : (
                    filteredInvoices.map((inv) => {
                      const balance = Math.max(0, inv.totalAmount - inv.paidAmount);
                      return (
                        <tr key={inv.id} className="hover:bg-slate-50/80">
                          <td className="px-3.5 py-2.5 font-mono font-semibold text-slate-900">
                            {inv.internalRef}
                          </td>
                          <td className="px-3.5 py-2.5 font-mono text-slate-700">
                            {inv.vendorInvoiceNo}
                          </td>
                          <td className="px-3.5 py-2.5 font-mono text-slate-600">
                            <div>{inv.poNumber}</div>
                            <div className="text-[11px] text-slate-400">{inv.grnNumber}</div>
                          </td>
                          <td className="px-3.5 py-2.5 tabular-nums text-slate-600">
                            <div>{formatDateIN(inv.invoiceDate)}</div>
                            <div className="text-[11px] text-slate-400">
                              Due {formatDateIN(inv.dueDate)}
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 text-right tabular-nums font-semibold text-slate-900">
                            {formatINR(inv.totalAmount)}
                          </td>
                          <td className="px-3.5 py-2.5 text-right tabular-nums text-emerald-700 font-medium">
                            {formatINR(inv.paidAmount)}
                          </td>
                          <td className="px-3.5 py-2.5 text-right tabular-nums font-medium text-slate-800">
                            {formatINR(balance)}
                          </td>
                          <td className="px-3.5 py-2.5">
                            <StatusTag status={inv.matchStatus} />
                          </td>
                          <td className="px-3.5 py-2.5">
                            <StatusTag status={inv.paymentStatus} />
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* PO DETAIL VIEW MODAL */}
      {viewingPo && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg max-w-4xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Purchase Order {viewingPo.poNumber}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Issued {formatDateIN(viewingPo.poDate)} · Deliver to {viewingPo.plantCode} ({viewingPo.locationName})
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadPurchaseOrderPDF(viewingPo)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md"
                >
                  <Download className="w-3.5 h-3.5" /> Download PDF
                </button>
                <button
                  type="button"
                  onClick={() => setViewingPo(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-md p-3.5">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                    Delivery Destination
                  </p>
                  <p className="font-medium text-slate-900 mt-0.5">{viewingPo.locationName}</p>
                  <p className="text-slate-600 mt-0.5 leading-relaxed">{viewingPo.deliveryAddress}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                    Billing Details
                  </p>
                  <p className="text-slate-700 mt-0.5 leading-relaxed">{viewingPo.billingAddress}</p>
                  <p className="text-slate-500 mt-1">
                    Tax Mode: <span className="font-medium text-slate-800">{viewingPo.taxType.replace('_', '-')}</span>
                  </p>
                </div>
                <div className="space-y-1">
                  <p className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                    Terms &amp; Schedule
                  </p>
                  <p className="text-slate-700">
                    Expected Delivery:{' '}
                    <span className="font-semibold text-slate-900">
                      {formatDateIN(viewingPo.expectedDeliveryDate)}
                    </span>
                  </p>
                  <p className="text-slate-700">Payment: {viewingPo.paymentTerms}</p>
                  <p className="text-slate-700">Buyer: {viewingPo.buyerName}</p>
                </div>
              </div>

              <div className="border border-slate-200 rounded-md overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2 text-left font-medium">SKU / Item</th>
                      <th className="px-3 py-2 text-left font-medium">HSN</th>
                      <th className="px-3 py-2 text-right font-medium">Ordered Qty</th>
                      <th className="px-3 py-2 text-right font-medium">Free</th>
                      <th className="px-3 py-2 text-right font-medium">Rate (₹)</th>
                      <th className="px-3 py-2 text-right font-medium">Disc %</th>
                      <th className="px-3 py-2 text-right font-medium">GST %</th>
                      <th className="px-3 py-2 text-right font-medium">Line Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {viewingPo.items.map((item, idx) => (
                      <tr key={`${item.productId}-${idx}`}>
                        <td className="px-3 py-2">
                          <div className="font-medium text-slate-900">{item.productName}</div>
                          <div className="text-[11px] font-mono text-slate-400">
                            {item.sku} · {item.uom}
                          </div>
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-600">{item.hsnCode}</td>
                        <td className="px-3 py-2 text-right tabular-nums font-medium">
                          {formatNumberIN(item.orderedQty)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-slate-500">
                          {formatNumberIN(item.freeQty)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {formatINR(item.unitPrice)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{item.discountPct}%</td>
                        <td className="px-3 py-2 text-right tabular-nums">{item.gstPct}%</td>
                        <td className="px-3 py-2 text-right tabular-nums font-semibold text-slate-900">
                          {formatINR(item.lineTotal)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                <div className="space-y-1.5 text-slate-600">
                  {viewingPo.specialInstructions && (
                    <p>
                      <span className="font-semibold text-slate-800">Special Instructions: </span>
                      {viewingPo.specialInstructions}
                    </p>
                  )}
                  {viewingPo.qualityRequirements && (
                    <p>
                      <span className="font-semibold text-slate-800">Quality Requirements: </span>
                      {viewingPo.qualityRequirements}
                    </p>
                  )}
                  {viewingPo.packagingInstructions && (
                    <p>
                      <span className="font-semibold text-slate-800">Packaging: </span>
                      {viewingPo.packagingInstructions}
                    </p>
                  )}
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-md p-3 space-y-1.5 tabular-nums">
                  <div className="flex justify-between text-slate-600">
                    <span>Taxable Value</span>
                    <span>{formatINR(viewingPo.taxableAmount)}</span>
                  </div>
                  {viewingPo.taxType === 'INTRA_STATE' ? (
                    <>
                      <div className="flex justify-between text-slate-600">
                        <span>CGST</span>
                        <span>{formatINR(viewingPo.cgstAmount)}</span>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>SGST</span>
                        <span>{formatINR(viewingPo.sgstAmount)}</span>
                      </div>
                    </>
                  ) : (
                    <div className="flex justify-between text-slate-600">
                      <span>IGST</span>
                      <span>{formatINR(viewingPo.igstAmount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-600">
                    <span>Freight &amp; Other Charges</span>
                    <span>{formatINR(viewingPo.freightCharges + viewingPo.otherCharges)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-slate-900 text-sm border-t border-slate-200 pt-1.5">
                    <span>Final PO Value</span>
                    <span>{formatINR(viewingPo.totalPoValue)}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DELIVERY TRACKING UPDATE MODAL */}
      {editingTracking && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveTrackingUpdate}
            className="bg-white rounded-lg max-w-md w-full p-5 space-y-4 text-xs shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <div className="flex items-center gap-2">
                <Package className="w-4 h-4 text-blue-600" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Update Delivery Tracking
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingTracking(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-md p-3 space-y-0.5">
              <p className="font-mono font-semibold text-slate-900">
                {editingTracking.poNumber} · {editingTracking.plantReceiving}
              </p>
              <p className="text-slate-700">{editingTracking.shortText}</p>
              <p className="text-[11px] text-slate-500 tabular-nums">
                Pending to Deliver: {formatNumberIN(editingTracking.stillToBeDelivered)} of{' '}
                {formatNumberIN(editingTracking.scheduledQty)} units
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Updated Delivery Date *
                </label>
                <input
                  required
                  type="date"
                  value={trackForm.deliveryDate}
                  onChange={(e) => setTrackForm({ ...trackForm, deliveryDate: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Dock Appointment Date
                </label>
                <input
                  type="date"
                  value={trackForm.appDate}
                  onChange={(e) => setTrackForm({ ...trackForm, appDate: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded"
                />
              </div>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Dispatch / Vehicle / LR Tracking Remarks
              </label>
              <textarea
                rows={3}
                maxLength={480}
                value={trackForm.remarks}
                onChange={(e) => setTrackForm({ ...trackForm, remarks: e.target.value })}
                placeholder="e.g. Dispatched via BlueDart Surface, Vehicle MH-04-DK-4821, LR #88412, ETA 14:00 hrs"
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded resize-none"
              />
            </div>

            <label className="flex items-center gap-2 text-slate-700 bg-amber-50/70 border border-amber-200 rounded-md p-2.5">
              <input
                type="checkbox"
                checked={trackForm.manualDelayFlag}
                onChange={(e) =>
                  setTrackForm({ ...trackForm, manualDelayFlag: e.target.checked })
                }
              />
              <span>Flag shipment as Delayed (alerts BharatiRetail Procurement &amp; Warehouse)</span>
            </label>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingTracking(null)}
                className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 rounded-md font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-1.5 font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-md"
              >
                {busy ? 'Saving...' : 'Save Delivery Update'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
