import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Download,
  FileText,
  Printer,
  Send,
  Copy,
  Edit3,
  XCircle,
  ArrowLeft,
  Trash2,
  Eye,
  CheckCircle2,
  Paperclip,
} from 'lucide-react';
import {
  ApprovalHistoryItem,
  PlantLocation,
  Product,
  PurchaseOrder,
  PurchaseRequisition,
  RoleCode,
} from '../../types/erp';
import {
  cancelPurchaseOrder,
  ErpDataSnapshot,
  fetchPoApprovalHistory,
  runPoApprovalAction,
  savePurchaseOrder,
  sendPoToVendor,
} from '../../lib/erpService';
import {
  calculatePoTotals,
  canRoleApproveLevel,
  getApprovalStageLabel,
  LineDraft,
  SuggestedPoDraft,
} from '../../lib/procurementEngine';
import { formatDateIN, formatINR, formatTimestampIN } from '../../lib/format';
import { downloadPurchaseOrderPDF, exportRowsToExcel, exportTableToPDF } from '../../lib/exports';
import { StatusTag } from '../StatusIndicator';

export interface PoPrefillPayload {
  requisition?: PurchaseRequisition;
  suggestion?: SuggestedPoDraft;
  duplicateFrom?: PurchaseOrder;
}

interface PurchaseOrdersModuleProps {
  data: ErpDataSnapshot;
  activeRole: RoleCode;
  globalSearch: string;
  selectedPoId: string | null;
  onSelectPoId: (id: string | null) => void;
  prefill: PoPrefillPayload | null;
  onClearPrefill: () => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

export const PurchaseOrdersModule: React.FC<PurchaseOrdersModuleProps> = ({
  data,
  activeRole,
  globalSearch,
  selectedPoId,
  onSelectPoId,
  prefill,
  onClearPrefill,
  onRefresh,
  onToast,
}) => {
  const canCreateOrEdit = ['SUPER_ADMIN', 'PURCHASE_MANAGER', 'PURCHASE_EXEC'].includes(activeRole);
  const allLocations = useMemo<Array<PlantLocation & { locType: 'STORE' | 'WAREHOUSE' }>>(
    () => [
      ...data.warehouses.map((w) => ({ ...w, locType: 'WAREHOUSE' as const })),
      ...data.stores.map((s) => ({ ...s, locType: 'STORE' as const })),
    ],
    [data.stores, data.warehouses]
  );
  const productMap = useMemo(() => new Map(data.products.map((p) => [p.id, p])), [data.products]);

  const [mode, setMode] = useState<'list' | 'form' | 'detail'>('list');
  const [editingPo, setEditingPo] = useState<PurchaseOrder | undefined>(undefined);

  // List filters
  const [searchTerm, setSearchTerm] = useState(globalSearch);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [storeFilter, setStoreFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState<'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc'>('date_desc');
  const [cancelTarget, setCancelTarget] = useState<PurchaseOrder | null>(null);

  // Form states
  const [vendorId, setVendorId] = useState('');
  const [locationId, setLocationId] = useState('');
  const [department, setDepartment] = useState('');
  const [buyerName, setBuyerName] = useState('');
  const [billingAddress, setBillingAddress] = useState(
    'BharatiRetail Corporate HQ, Lower Parel, Mumbai, Maharashtra - 400013'
  );
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState(
    new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
  );
  const [paymentTerms, setPaymentTerms] = useState('Net 30 Days');
  const [deliveryTerms, setDeliveryTerms] = useState('Door Delivery (FOR Destination)');
  const [freightCharges, setFreightCharges] = useState(0);
  const [otherCharges, setOtherCharges] = useState(0);
  const [specialInstructions, setSpecialInstructions] = useState(
    'Maintain minimum 75% shelf-life on delivery. Attach GST Tax Invoice.'
  );
  const [deliveryConditions, setDeliveryConditions] = useState('Prior dock appointment mandatory.');
  const [qualityRequirements, setQualityRequirements] = useState('Zero damaged cartons; legible MRP & batch codes.');
  const [packagingInstructions, setPackagingInstructions] = useState('Standard master corrugated shippers.');
  const [remarks, setRemarks] = useState('');
  const [attachmentInput, setAttachmentInput] = useState('');
  const [attachmentNames, setAttachmentNames] = useState<string[]>([]);
  const [linkedPrId, setLinkedPrId] = useState<string | undefined>(undefined);
  const [draftLines, setDraftLines] = useState<LineDraft[]>([]);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [saving, setSaving] = useState(false);

  // Detail state
  const [history, setHistory] = useState<ApprovalHistoryItem[]>([]);
  const [approvalComment, setApprovalComment] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  useEffect(() => {
    setSearchTerm(globalSearch);
  }, [globalSearch]);

  useEffect(() => {
    if (selectedPoId) {
      setMode('detail');
    }
  }, [selectedPoId]);

  const activePo = useMemo(
    () => data.purchaseOrders.find((p) => p.id === selectedPoId) || null,
    [data.purchaseOrders, selectedPoId]
  );

  useEffect(() => {
    if (mode === 'detail' && activePo) {
      fetchPoApprovalHistory(activePo.id)
        .then(setHistory)
        .catch(() => setHistory([]));
    }
  }, [mode, activePo]);

  const initBlankForm = () => {
    const firstVendor = data.vendors.find((v) => v.status === 'ACTIVE') || data.vendors[0];
    const firstLoc = allLocations[0];
    const firstProd = data.products[0];
    setEditingPo(undefined);
    setLinkedPrId(undefined);
    setVendorId(firstVendor?.id || '');
    setLocationId(firstLoc?.id || '');
    setDepartment(firstVendor?.vendorCategory || 'General Procurement');
    setBuyerName('Procurement Desk');
    setPaymentTerms(firstVendor?.paymentTerms || 'Net 30 Days');
    setDeliveryTerms('Door Delivery (FOR Destination)');
    setExpectedDeliveryDate(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
    setFreightCharges(0);
    setOtherCharges(0);
    setRemarks('');
    setAttachmentNames([]);
    setDraftLines(
      firstProd
        ? [
            {
              productId: firstProd.id,
              orderedQty: firstProd.moq || 20,
              freeQty: 0,
              unitPrice: firstProd.standardPurchasePrice,
              discountPct: 0,
              gstPct: firstProd.gstRate,
            },
          ]
        : []
    );
    setMode('form');
  };

  const openEditForm = (po: PurchaseOrder, duplicate = false) => {
    setEditingPo(duplicate ? undefined : po);
    setLinkedPrId(duplicate ? undefined : po.requisitionId || undefined);
    setVendorId(po.vendorId);
    setLocationId(po.locationId);
    setDepartment(po.department);
    setBuyerName(po.buyerName);
    setBillingAddress(po.billingAddress);
    setExpectedDeliveryDate(
      duplicate ? new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10) : po.expectedDeliveryDate
    );
    setPaymentTerms(po.paymentTerms);
    setDeliveryTerms(po.deliveryTerms || 'Door Delivery (FOR Destination)');
    setFreightCharges(po.freightCharges);
    setOtherCharges(po.otherCharges);
    setSpecialInstructions(po.specialInstructions || '');
    setDeliveryConditions(po.deliveryConditions || '');
    setQualityRequirements(po.qualityRequirements || '');
    setPackagingInstructions(po.packagingInstructions || '');
    setRemarks(duplicate ? `Duplicated from ${po.poNumber}` : po.remarks || '');
    setAttachmentNames(duplicate ? [] : po.attachmentNames || []);
    setDraftLines(
      po.items.map((it) => ({
        productId: it.productId,
        orderedQty: it.orderedQty,
        freeQty: it.freeQty,
        unitPrice: it.unitPrice,
        discountPct: it.discountPct,
        gstPct: it.gstPct,
        receivedQty: duplicate ? 0 : it.receivedQty,
      }))
    );
    setMode('form');
  };

  // Handle incoming prefill from PR conversion or Automated Reorder Suggestion
  useEffect(() => {
    if (!prefill) return;
    if (prefill.duplicateFrom) {
      openEditForm(prefill.duplicateFrom, true);
      onClearPrefill();
      return;
    }
    if (prefill.requisition) {
      const pr = prefill.requisition;
      const firstVendor = data.vendors.find((v) => v.status === 'ACTIVE') || data.vendors[0];
      setEditingPo(undefined);
      setLinkedPrId(pr.id);
      setVendorId(firstVendor?.id || '');
      setLocationId(pr.storeId);
      setDepartment(pr.department);
      setBuyerName('Procurement Desk');
      setPaymentTerms(firstVendor?.paymentTerms || 'Net 30 Days');
      setExpectedDeliveryDate(pr.requiredDeliveryDate);
      setRemarks(`Converted from Store Requisition ${pr.prNumber} (${pr.reason})`);
      setFreightCharges(0);
      setOtherCharges(0);
      setAttachmentNames([]);
      setDraftLines(
        pr.items.map((item) => {
          const prod = productMap.get(item.productId);
          return {
            productId: item.productId,
            orderedQty: item.requiredQty,
            freeQty: 0,
            unitPrice: prod?.standardPurchasePrice ?? 100,
            discountPct: 0,
            gstPct: prod?.gstRate ?? 18,
          };
        })
      );
      setMode('form');
      onClearPrefill();
      return;
    }
    if (prefill.suggestion) {
      const sug = prefill.suggestion;
      const vendor = data.vendors.find((v) => v.id === sug.vendorId) || data.vendors[0];
      setEditingPo(undefined);
      setLinkedPrId(undefined);
      setVendorId(vendor?.id || sug.vendorId);
      setLocationId(sug.locationId);
      setDepartment(vendor?.vendorCategory || 'Auto-Replenishment');
      setBuyerName('Replenishment Desk');
      setPaymentTerms(vendor?.paymentTerms || 'Net 30 Days');
      setExpectedDeliveryDate(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
      setRemarks(`Auto-suggested replenishment for ${sug.items.length} low-stock SKU(s) at ${sug.plantCode}`);
      setFreightCharges(0);
      setOtherCharges(0);
      setAttachmentNames([]);
      setDraftLines(
        sug.items.map((item) => ({
          productId: item.productId,
          orderedQty: item.suggestedOrderQty,
          freeQty: 0,
          unitPrice: item.unitPrice,
          discountPct: 0,
          gstPct: item.gstRate,
        }))
      );
      setMode('form');
      onClearPrefill();
    }
  }, [prefill]);

  const selectedVendor = data.vendors.find((v) => v.id === vendorId);
  const selectedLocation = allLocations.find((l) => l.id === locationId);

  const liveCalc = useMemo(() => {
    return calculatePoTotals(
      selectedVendor?.stateCode || '27',
      selectedLocation?.stateCode || '27',
      draftLines,
      productMap,
      freightCharges,
      otherCharges
    );
  }, [selectedVendor, selectedLocation, draftLines, productMap, freightCharges, otherCharges]);

  const filteredPos = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return data.purchaseOrders
      .filter((po) => {
        if (q && !`${po.poNumber} ${po.vendorName} ${po.vendorCode} ${po.plantCode}`.toLowerCase().includes(q)) {
          return false;
        }
        if (statusFilter !== 'ALL' && po.approvalStatus !== statusFilter) return false;
        if (storeFilter !== 'ALL' && po.plantCode !== storeFilter) return false;
        if (categoryFilter !== 'ALL' && !po.categorySummary.includes(categoryFilter)) return false;
        if (dateFrom && po.poDate < dateFrom) return false;
        if (dateTo && po.poDate > dateTo) return false;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'date_asc') return a.poDate.localeCompare(b.poDate);
        if (sortBy === 'amount_desc') return b.totalPoValue - a.totalPoValue;
        if (sortBy === 'amount_asc') return a.totalPoValue - b.totalPoValue;
        return b.poDate.localeCompare(a.poDate) || b.poNumber.localeCompare(a.poNumber);
      });
  }, [data.purchaseOrders, searchTerm, statusFilter, storeFilter, categoryFilter, dateFrom, dateTo, sortBy]);

  const handleSavePo = async (submitForApproval: boolean) => {
    if (!selectedVendor || !selectedLocation) {
      onToast('Please select a valid vendor and delivery plant/warehouse.', 'error');
      return;
    }
    if (draftLines.length === 0 || liveCalc.items.length === 0) {
      onToast('Please add at least one product line with quantity > 0.', 'error');
      return;
    }
    setSaving(true);
    try {
      const poId = await savePurchaseOrder({
        existingPo: editingPo,
        vendor: selectedVendor,
        locationType: selectedLocation.locType,
        location: selectedLocation,
        department,
        buyerName,
        billingAddress,
        expectedDeliveryDate,
        paymentTerms,
        deliveryTerms,
        freightCharges,
        otherCharges,
        specialInstructions,
        deliveryConditions,
        qualityRequirements,
        packagingInstructions,
        remarks,
        attachmentNames,
        requisitionId: linkedPrId,
        submitForApproval,
        drafts: draftLines,
        productMap,
        activeRole,
      });
      await onRefresh();
      onSelectPoId(poId);
      setMode('detail');
      setShowPreviewModal(false);
      onToast(
        submitForApproval
          ? 'Purchase Order submitted for multi-level approval.'
          : 'Purchase Order saved as Draft.',
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save Purchase Order.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleApprovalAction = async (action: 'SUBMIT' | 'APPROVE' | 'REJECT' | 'REQUEST_MODIFICATION') => {
    if (!activePo) return;
    setActionBusy(true);
    try {
      await runPoApprovalAction(activePo, action, approvalComment, activeRole);
      setApprovalComment('');
      await onRefresh();
      const updatedHist = await fetchPoApprovalHistory(activePo.id);
      setHistory(updatedHist);
      onToast(`Action "${action.replaceAll('_', ' ')}" recorded on ${activePo.poNumber}.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to execute approval action.', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleSendToVendor = async (po: PurchaseOrder) => {
    setActionBusy(true);
    try {
      await sendPoToVendor(po, activeRole);
      await onRefresh();
      const updatedHist = await fetchPoApprovalHistory(po.id);
      setHistory(updatedHist);
      onToast(`${po.poNumber} marked as Dispatched to ${po.vendorName}.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Dispatch failed.', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const confirmCancelPo = async () => {
    if (!cancelTarget) return;
    setActionBusy(true);
    try {
      await cancelPurchaseOrder(cancelTarget, activeRole);
      setCancelTarget(null);
      await onRefresh();
      onToast(`${cancelTarget.poNumber} has been cancelled.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to cancel PO.', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleExportExcel = () => {
    exportRowsToExcel(
      filteredPos.map((po) => ({
        'PO Number': po.poNumber,
        'PO Date': formatDateIN(po.poDate),
        'Vendor Name': po.vendorName,
        'Vendor Code': po.vendorCode,
        'Store / DC': `${po.plantCode} - ${po.locationName}`,
        Category: po.categorySummary,
        'Total Qty': po.totalQty,
        'Basic Amount (INR)': po.taxableAmount,
        'GST Amount (INR)': po.cgstAmount + po.sgstAmount + po.igstAmount,
        'Total PO Value (INR)': po.totalPoValue,
        'Expected Delivery': formatDateIN(po.expectedDeliveryDate),
        'Created By': po.createdByName,
        'Approval Status': po.approvalStatus,
        'Delivery Status': po.deliveryStatus,
      })),
      'Purchase Orders',
      `Purchase_Orders_${new Date().toISOString().slice(0, 10)}`
    );
  };

  const handleExportPdf = () => {
    exportTableToPDF(
      'Purchase Order Register',
      ['PO #', 'Date', 'Vendor', 'Plant', 'Qty', 'Taxable', 'GST', 'Total Value', 'Approval', 'Delivery'],
      filteredPos.map((po) => [
        po.poNumber,
        formatDateIN(po.poDate),
        po.vendorName.slice(0, 26),
        po.plantCode,
        po.totalQty,
        po.taxableAmount.toFixed(2),
        (po.cgstAmount + po.sgstAmount + po.igstAmount).toFixed(2),
        po.totalPoValue.toFixed(2),
        po.approvalStatus,
        po.deliveryStatus,
      ]),
      `Purchase_Orders_${new Date().toISOString().slice(0, 10)}`
    );
  };

  // ==================== DETAIL VIEW ====================
  if (mode === 'detail' && activePo) {
    const canEdit =
      canCreateOrEdit && ['DRAFT', 'MODIFICATION_REQUESTED'].includes(activePo.approvalStatus);
    const canApproveNow =
      ['PENDING_L1', 'PENDING_L2', 'PENDING_FINAL'].includes(activePo.approvalStatus) &&
      canRoleApproveLevel(activeRole, activePo.currentApprovalLevel);
    const canSubmitNow =
      canCreateOrEdit && ['DRAFT', 'MODIFICATION_REQUESTED'].includes(activePo.approvalStatus);
    const canSendVendor = canCreateOrEdit && activePo.approvalStatus === 'APPROVED' && !activePo.sentToVendorAt;

    return (
      <div className="space-y-4">
        {/* Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 no-print">
          <button
            type="button"
            onClick={() => {
              onSelectPoId(null);
              setMode('list');
            }}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Purchase Orders
          </button>
          <div className="flex flex-wrap items-center gap-2">
            {canEdit && (
              <button
                type="button"
                onClick={() => openEditForm(activePo, false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-md whitespace-nowrap shrink-0"
              >
                <Edit3 className="w-3.5 h-3.5" /> Edit PO
              </button>
            )}
            {canCreateOrEdit && (
              <button
                type="button"
                onClick={() => openEditForm(activePo, true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-md whitespace-nowrap shrink-0"
              >
                <Copy className="w-3.5 h-3.5" /> Duplicate
              </button>
            )}
            <button
              type="button"
              onClick={() => downloadPurchaseOrderPDF(activePo)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-md whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" /> Download PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-md whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" /> Print PO
            </button>
            {canSendVendor && (
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => handleSendToVendor(activePo)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-md whitespace-nowrap shrink-0"
              >
                <Send className="w-3.5 h-3.5" /> Send PO to Vendor
              </button>
            )}
          </div>
        </div>

        {/* Inline Approval Action Bar */}
        {(canApproveNow || canSubmitNow) && (
          <div className="bg-white border border-slate-200 rounded-lg p-4 no-print">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {canSubmitNow
                    ? 'Submit Purchase Order for Approval'
                    : `Approval Decision Required · ${getApprovalStageLabel(activePo.currentApprovalLevel)}`}
                </h3>
                <p className="text-xs text-slate-500">
                  All actions are stamped with approver identity and recorded in the immutable audit timeline.
                </p>
              </div>
              <StatusTag status={activePo.approvalStatus} />
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={approvalComment}
                onChange={(e) => setApprovalComment(e.target.value)}
                placeholder="Enter approval comments (mandatory for Reject or Request Modification)..."
                className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-md focus:outline-none focus:border-blue-500"
              />
              {canSubmitNow ? (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => handleApprovalAction('SUBMIT')}
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md whitespace-nowrap shrink-0"
                >
                  Submit for Approval
                </button>
              ) : (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => handleApprovalAction('APPROVE')}
                    className="px-3.5 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-md whitespace-nowrap"
                  >
                    Approve Stage
                  </button>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => handleApprovalAction('REQUEST_MODIFICATION')}
                    className="px-3.5 py-2 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-md whitespace-nowrap"
                  >
                    Request Modification
                  </button>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => handleApprovalAction('REJECT')}
                    className="px-3.5 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-md whitespace-nowrap"
                  >
                    Reject
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Printable GST Purchase Order Document */}
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-blue-700">
                BharatiRetail Procurement ERP
              </p>
              <h2 className="text-xl font-bold text-slate-900 mt-0.5">
                PURCHASE ORDER · <span className="font-mono">{activePo.poNumber}</span>
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                PO Date: <span className="font-medium text-slate-700">{formatDateIN(activePo.poDate)}</span> · Expected Delivery:{' '}
                <span className="font-medium text-slate-700">{formatDateIN(activePo.expectedDeliveryDate)}</span> · Tax Regime:{' '}
                <span className="font-medium text-slate-700">
                  {activePo.taxType === 'INTRA_STATE' ? 'Intra-State (CGST + SGST)' : 'Inter-State (IGST)'}
                </span>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <StatusTag status={activePo.approvalStatus} />
              <StatusTag status={activePo.deliveryStatus} />
            </div>
          </div>

          {/* Parties Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md">
              <p className="font-semibold text-slate-500 uppercase text-[10px] tracking-wider">Vendor Details</p>
              <p className="text-sm font-semibold text-slate-900 mt-1">{activePo.vendorName}</p>
              <p className="text-slate-600 mt-0.5 font-mono">Code: {activePo.vendorCode}</p>
              <p className="text-slate-600 font-mono">GSTIN: {activePo.vendorGstin} (State {activePo.vendorStateCode})</p>
              <p className="text-slate-600 mt-1">Payment Terms: {activePo.paymentTerms}</p>
            </div>
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md">
              <p className="font-semibold text-slate-500 uppercase text-[10px] tracking-wider">Ship To / Receiving Plant</p>
              <p className="text-sm font-semibold text-slate-900 mt-1">
                {activePo.plantCode} · {activePo.locationName}
              </p>
              <p className="text-slate-600 mt-0.5">{activePo.deliveryAddress}</p>
              <p className="text-slate-600 mt-1">Delivery Terms: {activePo.deliveryTerms || 'Standard FOR'}</p>
            </div>
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md">
              <p className="font-semibold text-slate-500 uppercase text-[10px] tracking-wider">Billing & Buyer Info</p>
              <p className="text-slate-700 mt-1">{activePo.billingAddress}</p>
              <p className="text-slate-600 mt-1">Department: {activePo.department}</p>
              <p className="text-slate-600">Buyer: {activePo.buyerName}</p>
              {activePo.sentToVendorAt && (
                <p className="text-emerald-700 font-medium mt-1">
                  Dispatched to Vendor: {formatDateIN(activePo.sentToVendorAt)}
                </p>
              )}
            </div>
          </div>

          {/* Line Items Table */}
          <div className="overflow-x-auto border border-slate-200 rounded-md">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">#</th>
                  <th className="px-3 py-2 text-left font-medium">SKU / EAN</th>
                  <th className="px-3 py-2 text-left font-medium">Product & Brand</th>
                  <th className="px-3 py-2 text-left font-medium">HSN</th>
                  <th className="px-3 py-2 text-right font-medium">Ord / Rec</th>
                  <th className="px-3 py-2 text-right font-medium">Rate (₹)</th>
                  <th className="px-3 py-2 text-right font-medium">Disc %</th>
                  <th className="px-3 py-2 text-right font-medium">Taxable</th>
                  <th className="px-3 py-2 text-right font-medium">GST %</th>
                  <th className="px-3 py-2 text-right font-medium">Line Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activePo.items.map((it, idx) => (
                  <tr key={`${it.productId}-${idx}`}>
                    <td className="px-3 py-2 tabular-nums text-slate-500">{idx + 1}</td>
                    <td className="px-3 py-2 font-mono">
                      <div className="font-medium text-slate-900">{it.sku}</div>
                      <div className="text-[10px] text-slate-400">{it.barcode}</div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-medium text-slate-900">{it.productName}</div>
                      <div className="text-[11px] text-slate-500">
                        {it.brand} · {it.uom} {it.size ? `· ${it.size}` : ''}
                      </div>
                    </td>
                    <td className="px-3 py-2 font-mono text-slate-600">{it.hsnCode}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      <span className="font-medium text-slate-900">{it.orderedQty}</span>
                      {it.freeQty > 0 && <span className="text-emerald-700"> (+{it.freeQty})</span>}
                      <div className="text-[10px] text-slate-500">Rec: {it.receivedQty}</div>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatINR(it.unitPrice)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{it.discountPct}%</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatINR(it.taxableValue)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{it.gstPct}%</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums text-slate-900">
                      {formatINR(it.lineTotal)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Totals & Terms */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-2 text-xs text-slate-600">
              {activePo.specialInstructions && (
                <div>
                  <span className="font-semibold text-slate-800">Special Instructions: </span>
                  {activePo.specialInstructions}
                </div>
              )}
              {activePo.deliveryConditions && (
                <div>
                  <span className="font-semibold text-slate-800">Delivery Conditions: </span>
                  {activePo.deliveryConditions}
                </div>
              )}
              {activePo.qualityRequirements && (
                <div>
                  <span className="font-semibold text-slate-800">Quality Requirements: </span>
                  {activePo.qualityRequirements}
                </div>
              )}
              {activePo.packagingInstructions && (
                <div>
                  <span className="font-semibold text-slate-800">Packaging: </span>
                  {activePo.packagingInstructions}
                </div>
              )}
              {activePo.remarks && (
                <div>
                  <span className="font-semibold text-slate-800">Remarks: </span>
                  {activePo.remarks}
                </div>
              )}
              {activePo.attachmentNames && activePo.attachmentNames.length > 0 && (
                <div className="pt-2">
                  <span className="font-semibold text-slate-800">Attachments:</span>
                  <div className="flex flex-wrap gap-1.5 mt-1">
                    {activePo.attachmentNames.map((f) => (
                      <span key={f} className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-100 border border-slate-200 rounded text-[11px]">
                        <Paperclip className="w-3 h-3" /> {f}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-md p-4 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-600">Gross Product Value</span>
                <span className="tabular-nums font-medium">{formatINR(activePo.grossAmount)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Total Discount</span>
                <span className="tabular-nums text-emerald-700">- {formatINR(activePo.discountAmount)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-1.5">
                <span className="text-slate-700 font-medium">Taxable Amount</span>
                <span className="tabular-nums font-medium">{formatINR(activePo.taxableAmount)}</span>
              </div>
              {activePo.taxType === 'INTRA_STATE' ? (
                <>
                  <div className="flex justify-between">
                    <span className="text-slate-600">CGST</span>
                    <span className="tabular-nums">{formatINR(activePo.cgstAmount)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">SGST</span>
                    <span className="tabular-nums">{formatINR(activePo.sgstAmount)}</span>
                  </div>
                </>
              ) : (
                <div className="flex justify-between">
                  <span className="text-slate-600">IGST</span>
                  <span className="tabular-nums">{formatINR(activePo.igstAmount)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-600">Freight Charges</span>
                <span className="tabular-nums">{formatINR(activePo.freightCharges)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Other Charges</span>
                <span className="tabular-nums">{formatINR(activePo.otherCharges)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Round Off</span>
                <span className="tabular-nums">{activePo.roundOff >= 0 ? `+${activePo.roundOff.toFixed(2)}` : activePo.roundOff.toFixed(2)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-300 pt-2 text-sm font-bold text-slate-900">
                <span>Final PO Value</span>
                <span className="tabular-nums">{formatINR(activePo.totalPoValue)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Approval History Timeline */}
        <div className="bg-white border border-slate-200 rounded-lg p-4 no-print">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Approval & Activity History</h3>
          {history.length === 0 ? (
            <p className="text-xs text-slate-400">No workflow actions recorded yet.</p>
          ) : (
            <div className="space-y-2.5">
              {history.map((h) => (
                <div key={h.id} className="flex items-start justify-between gap-3 p-3 bg-slate-50 border border-slate-200 rounded-md text-xs">
                  <div>
                    <div className="flex items-center gap-2">
                      <StatusTag status={h.action} />
                      <span className="font-semibold text-slate-800">{h.approverName}</span>
                      <span className="text-slate-500">({h.approverRole})</span>
                      {h.approvalLevel > 0 && (
                        <span className="text-[11px] font-mono text-slate-500">Level {h.approvalLevel}</span>
                      )}
                    </div>
                    {h.comments && <p className="text-slate-600 mt-1">{h.comments}</p>}
                  </div>
                  <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                    {formatTimestampIN(h.actedAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ==================== CREATE / EDIT FORM ====================
  if (mode === 'form') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMode('list')}
              className="p-1.5 text-slate-600 hover:bg-slate-200/70 rounded-md"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h1 className="text-lg font-semibold text-slate-900">
                {editingPo ? `Edit Purchase Order · ${editingPo.poNumber}` : 'Create New Purchase Order'}
              </h1>
              <p className="text-xs text-slate-500">
                Automatic Indian GST ({liveCalc.taxType === 'INTRA_STATE' ? 'Intra-State CGST + SGST' : 'Inter-State IGST'}) based on Vendor & Delivery state codes
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPreviewModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-md whitespace-nowrap shrink-0"
            >
              <Eye className="w-3.5 h-3.5" /> Preview PO
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSavePo(false)}
              className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-md whitespace-nowrap shrink-0"
            >
              Save as Draft
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSavePo(true)}
              className="px-4 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-md whitespace-nowrap shrink-0"
            >
              {saving ? 'Saving...' : 'Submit for Approval'}
            </button>
          </div>
        </div>

        {/* Section A: General Information */}
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-4">A. General Information</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Vendor *</label>
              <select
                value={vendorId}
                onChange={(e) => {
                  const v = data.vendors.find((x) => x.id === e.target.value);
                  setVendorId(e.target.value);
                  if (v) {
                    setPaymentTerms(v.paymentTerms);
                    setDepartment(v.vendorCategory);
                  }
                }}
                className="w-full px-2.5 py-2 border border-slate-200 rounded-md bg-white"
              >
                <option value="">Select vendor...</option>
                {data.vendors
                  .filter((v) => v.status === 'ACTIVE')
                  .map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.vendorCode} — {v.companyName} ({v.state})
                    </option>
                  ))}
              </select>
              {selectedVendor && (
                <p className="text-[11px] text-slate-500 mt-1 font-mono">
                  GSTIN: {selectedVendor.gstin} · State Code: {selectedVendor.stateCode}
                </p>
              )}
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Receiving Store / Warehouse *</label>
              <select
                value={locationId}
                onChange={(e) => setLocationId(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-200 rounded-md bg-white"
              >
                <option value="">Select receiving plant...</option>
                {allLocations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    [{loc.locType}] {loc.plantCode} — {loc.name} ({loc.state})
                  </option>
                ))}
              </select>
              {selectedLocation && (
                <p className="text-[11px] text-slate-500 mt-1">
                  State Code: {selectedLocation.stateCode} ·{' '}
                  <span className="font-semibold text-blue-700">
                    {liveCalc.taxType === 'INTRA_STATE' ? 'Intra-State GST' : 'Inter-State IGST'}
                  </span>
                </p>
              )}
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Expected Delivery Date *</label>
              <input
                type="date"
                value={expectedDeliveryDate}
                onChange={(e) => setExpectedDeliveryDate(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-200 rounded-md"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Purchase Department</label>
              <input
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-200 rounded-md"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Buyer Name</label>
              <input
                type="text"
                value={buyerName}
                onChange={(e) => setBuyerName(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-200 rounded-md"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Payment Terms</label>
              <input
                type="text"
                value={paymentTerms}
                onChange={(e) => setPaymentTerms(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-200 rounded-md"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Billing Address</label>
              <input
                type="text"
                value={billingAddress}
                onChange={(e) => setBillingAddress(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-200 rounded-md"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Delivery Terms</label>
              <input
                type="text"
                value={deliveryTerms}
                onChange={(e) => setDeliveryTerms(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-200 rounded-md"
              />
            </div>
          </div>
        </div>

        {/* Section B: Product Lines */}
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-900">B. Product Information ({draftLines.length} lines)</h2>
            <button
              type="button"
              onClick={() => {
                const p = data.products[0];
                if (!p) return;
                setDraftLines((prev) => [
                  ...prev,
                  {
                    productId: p.id,
                    orderedQty: p.moq || 10,
                    freeQty: 0,
                    unitPrice: p.standardPurchasePrice,
                    discountPct: 0,
                    gstPct: p.gstRate,
                  },
                ]);
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> Add Product Line
            </button>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-md">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-2.5 py-2 text-left font-medium min-w-[240px]">Product (SKU / Name)</th>
                  <th className="px-2 py-2 text-left font-medium">HSN / UOM</th>
                  <th className="px-2 py-2 text-right font-medium w-20">Qty</th>
                  <th className="px-2 py-2 text-right font-medium w-16">Free</th>
                  <th className="px-2 py-2 text-right font-medium w-24">Rate (₹)</th>
                  <th className="px-2 py-2 text-right font-medium w-16">Disc %</th>
                  <th className="px-2 py-2 text-right font-medium w-20">GST %</th>
                  <th className="px-2.5 py-2 text-right font-medium">Line Total</th>
                  <th className="px-2 py-2 w-10"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {draftLines.map((line, idx) => {
                  const prod = productMap.get(line.productId);
                  const calcItem = liveCalc.items[idx];
                  return (
                    <tr key={idx}>
                      <td className="px-2.5 py-2">
                        <select
                          value={line.productId}
                          onChange={(e) => {
                            const np = productMap.get(e.target.value);
                            setDraftLines((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? {
                                      ...row,
                                      productId: e.target.value,
                                      unitPrice: np?.standardPurchasePrice ?? row.unitPrice,
                                      gstPct: np?.gstRate ?? row.gstPct,
                                    }
                                  : row
                              )
                            );
                          }}
                          className="w-full px-2 py-1.5 border border-slate-200 rounded bg-white"
                        >
                          {data.products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.sku} · {p.name} ({p.brand})
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2 py-2 font-mono text-[11px] text-slate-600">
                        {prod?.hsnCode || '—'} / {prod?.uom || '—'}
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="number"
                          min={1}
                          value={line.orderedQty}
                          onChange={(e) =>
                            setDraftLines((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, orderedQty: Number(e.target.value) } : r))
                            )
                          }
                          className="w-full px-2 py-1 text-right border border-slate-200 rounded tabular-nums"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="number"
                          min={0}
                          value={line.freeQty}
                          onChange={(e) =>
                            setDraftLines((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, freeQty: Number(e.target.value) } : r))
                            )
                          }
                          className="w-full px-2 py-1 text-right border border-slate-200 rounded tabular-nums"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={line.unitPrice}
                          onChange={(e) =>
                            setDraftLines((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, unitPrice: Number(e.target.value) } : r))
                            )
                          }
                          className="w-full px-2 py-1 text-right border border-slate-200 rounded tabular-nums"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="0.5"
                          value={line.discountPct}
                          onChange={(e) =>
                            setDraftLines((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, discountPct: Number(e.target.value) } : r))
                            )
                          }
                          className="w-full px-2 py-1 text-right border border-slate-200 rounded tabular-nums"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <select
                          value={line.gstPct}
                          onChange={(e) =>
                            setDraftLines((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, gstPct: Number(e.target.value) } : r))
                            )
                          }
                          className="w-full px-1.5 py-1 border border-slate-200 rounded bg-white tabular-nums"
                        >
                          {[0, 5, 12, 18, 28].map((r) => (
                            <option key={r} value={r}>
                              {r}%
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2.5 py-2 text-right font-semibold tabular-nums">
                        {formatINR(calcItem?.lineTotal || 0)}
                      </td>
                      <td className="px-2 py-2 text-center">
                        <button
                          type="button"
                          onClick={() => setDraftLines((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-1 text-slate-400 hover:text-red-600"
                          title="Remove line"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Section C & D */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3 text-xs">
            <h2 className="text-sm font-semibold text-slate-900">D. Additional Instructions & Attachments</h2>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Special Instructions</label>
              <input
                type="text"
                value={specialInstructions}
                onChange={(e) => setSpecialInstructions(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Delivery Conditions</label>
              <input
                type="text"
                value={deliveryConditions}
                onChange={(e) => setDeliveryConditions(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Quality & Packaging Requirements</label>
              <input
                type="text"
                value={qualityRequirements}
                onChange={(e) => setQualityRequirements(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Remarks</label>
              <textarea
                rows={2}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Attachment Reference Names</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={attachmentInput}
                  onChange={(e) => setAttachmentInput(e.target.value)}
                  placeholder="e.g. RateContract_FY26.pdf"
                  className="flex-1 px-2.5 py-1.5 border border-slate-200 rounded-md"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (attachmentInput.trim()) {
                      setAttachmentNames((prev) => [...prev, attachmentInput.trim()]);
                      setAttachmentInput('');
                    }
                  }}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 rounded-md font-medium whitespace-nowrap"
                >
                  Add
                </button>
              </div>
              {attachmentNames.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {attachmentNames.map((name, i) => (
                    <span key={i} className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-100 rounded text-[11px]">
                      {name}
                      <button
                        type="button"
                        onClick={() => setAttachmentNames((prev) => prev.filter((_, idx) => idx !== i))}
                        className="text-slate-400 hover:text-red-600"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5 text-xs space-y-2.5">
            <h2 className="text-sm font-semibold text-slate-900">C. Automatic Tax & Value Calculation</h2>
            <div className="grid grid-cols-2 gap-3 pb-2">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Freight Charges (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={freightCharges}
                  onChange={(e) => setFreightCharges(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md tabular-nums"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Other Charges (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={otherCharges}
                  onChange={(e) => setOtherCharges(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md tabular-nums"
                />
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-md p-3.5 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-600">Gross Product Value</span>
                <span className="tabular-nums font-medium">{formatINR(liveCalc.grossAmount)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Total Discount</span>
                <span className="tabular-nums text-emerald-700">- {formatINR(liveCalc.discountAmount)}</span>
              </div>
              <div className="flex justify-between font-medium border-t border-slate-200 pt-1.5">
                <span>Taxable Amount</span>
                <span className="tabular-nums">{formatINR(liveCalc.taxableAmount)}</span>
              </div>
              {liveCalc.taxType === 'INTRA_STATE' ? (
                <>
                  <div className="flex justify-between">
                    <span className="text-slate-600">CGST</span>
                    <span className="tabular-nums">{formatINR(liveCalc.cgstAmount)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">SGST</span>
                    <span className="tabular-nums">{formatINR(liveCalc.sgstAmount)}</span>
                  </div>
                </>
              ) : (
                <div className="flex justify-between">
                  <span className="text-slate-600">IGST</span>
                  <span className="tabular-nums">{formatINR(liveCalc.igstAmount)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-600">Freight + Other Charges</span>
                <span className="tabular-nums">{formatINR(liveCalc.freightCharges + liveCalc.otherCharges)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Round Off</span>
                <span className="tabular-nums">{liveCalc.roundOff.toFixed(2)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-300 pt-2 text-sm font-bold text-slate-900">
                <span>Final PO Value</span>
                <span className="tabular-nums">{formatINR(liveCalc.totalPoValue)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Preview Modal */}
        {showPreviewModal && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-lg max-w-2xl w-full p-6 max-h-[85vh] overflow-y-auto space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <h3 className="text-base font-semibold text-slate-900">Purchase Order Summary Preview</h3>
                <button
                  type="button"
                  onClick={() => setShowPreviewModal(false)}
                  className="text-slate-500 hover:text-slate-800 text-sm"
                >
                  Close
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-slate-500">Vendor:</span>{' '}
                  <strong className="text-slate-900">{selectedVendor?.companyName}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Plant:</span>{' '}
                  <strong className="text-slate-900">{selectedLocation?.plantCode} · {selectedLocation?.name}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Expected Delivery:</span>{' '}
                  <strong>{formatDateIN(expectedDeliveryDate)}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Tax Regime:</span>{' '}
                  <strong>{liveCalc.taxType === 'INTRA_STATE' ? 'CGST + SGST' : 'IGST'}</strong>
                </div>
              </div>
              <div className="border border-slate-200 rounded overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2 text-left">SKU</th>
                      <th className="px-3 py-2 text-left">Item</th>
                      <th className="px-3 py-2 text-right">Qty</th>
                      <th className="px-3 py-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {liveCalc.items.map((it, i) => (
                      <tr key={i}>
                        <td className="px-3 py-1.5 font-mono">{it.sku}</td>
                        <td className="px-3 py-1.5">{it.productName}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{it.orderedQty}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums font-medium">{formatINR(it.lineTotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                <span className="text-sm font-bold text-slate-900 tabular-nums">
                  Final Payable: {formatINR(liveCalc.totalPoValue)}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSavePo(false)}
                    className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md"
                  >
                    Save Draft
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSavePo(true)}
                    className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md"
                  >
                    Submit for Approval
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ==================== LIST VIEW ====================
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Purchase Order Management</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {filteredPos.length} of {data.purchaseOrders.length} purchase orders · Indian GST compliant
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-md whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-md whitespace-nowrap shrink-0"
          >
            <FileText className="w-3.5 h-3.5" /> PDF
          </button>
          {canCreateOrEdit && (
            <button
              type="button"
              onClick={initBlankForm}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" /> Create Purchase Order
            </button>
          )}
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5 text-xs">
        <div className="relative lg:col-span-2">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search PO #, vendor, code..."
            className="w-full pl-8 pr-2.5 py-1.5 border border-slate-200 rounded-md"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-2.5 py-1.5 border border-slate-200 rounded-md bg-white"
        >
          <option value="ALL">All Approval Statuses</option>
          <option value="DRAFT">Draft</option>
          <option value="PENDING_L1">Pending L1</option>
          <option value="PENDING_L2">Pending L2</option>
          <option value="PENDING_FINAL">Pending Final</option>
          <option value="APPROVED">Approved</option>
          <option value="MODIFICATION_REQUESTED">Modification Requested</option>
          <option value="REJECTED">Rejected</option>
          <option value="CANCELLED">Cancelled</option>
        </select>
        <select
          value={storeFilter}
          onChange={(e) => setStoreFilter(e.target.value)}
          className="px-2.5 py-1.5 border border-slate-200 rounded-md bg-white"
        >
          <option value="ALL">All Stores / DCs</option>
          {allLocations.map((l) => (
            <option key={l.id} value={l.plantCode}>
              {l.plantCode}
            </option>
          ))}
        </select>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-2.5 py-1.5 border border-slate-200 rounded-md bg-white"
        >
          <option value="ALL">All Categories</option>
          {data.categories.map((c) => (
            <option key={c.id} value={c.name}>
              {c.name}
            </option>
          ))}
        </select>
        <div className="flex gap-1.5">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            title="From Date"
            className="w-1/2 px-1.5 py-1.5 border border-slate-200 rounded-md"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            title="To Date"
            className="w-1/2 px-1.5 py-1.5 border border-slate-200 rounded-md"
          />
        </div>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
          className="px-2.5 py-1.5 border border-slate-200 rounded-md bg-white"
        >
          <option value="date_desc">Sort: Newest Date</option>
          <option value="date_asc">Sort: Oldest Date</option>
          <option value="amount_desc">Sort: Highest Value</option>
          <option value="amount_asc">Sort: Lowest Value</option>
        </select>
      </div>

      {/* 15-Column Purchase Order Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs whitespace-nowrap">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-3 py-2.5 text-left font-medium">PO Number</th>
                <th className="px-3 py-2.5 text-left font-medium">PO Date</th>
                <th className="px-3 py-2.5 text-left font-medium">Vendor Name</th>
                <th className="px-3 py-2.5 text-left font-medium">Vendor Code</th>
                <th className="px-3 py-2.5 text-left font-medium">Store / DC</th>
                <th className="px-3 py-2.5 text-left font-medium">Category</th>
                <th className="px-3 py-2.5 text-right font-medium">Total Qty</th>
                <th className="px-3 py-2.5 text-right font-medium">Basic Amt</th>
                <th className="px-3 py-2.5 text-right font-medium">GST Amt</th>
                <th className="px-3 py-2.5 text-right font-medium">Total Value</th>
                <th className="px-3 py-2.5 text-left font-medium">Exp. Delivery</th>
                <th className="px-3 py-2.5 text-left font-medium">Created By</th>
                <th className="px-3 py-2.5 text-left font-medium">Approval</th>
                <th className="px-3 py-2.5 text-left font-medium">Delivery</th>
                <th className="px-3 py-2.5 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredPos.map((po) => {
                const gstTotal = po.cgstAmount + po.sgstAmount + po.igstAmount;
                const canEditRow =
                  canCreateOrEdit && ['DRAFT', 'MODIFICATION_REQUESTED'].includes(po.approvalStatus);
                const canCancelRow =
                  canCreateOrEdit &&
                  !['CANCELLED', 'REJECTED'].includes(po.approvalStatus) &&
                  po.deliveryStatus !== 'FULLY_DELIVERED';
                return (
                  <tr key={po.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-mono">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectPoId(po.id);
                          setMode('detail');
                        }}
                        className="text-blue-600 hover:underline font-medium"
                      >
                        {po.poNumber}
                      </button>
                    </td>
                    <td className="px-3 py-2.5 tabular-nums text-slate-600">{formatDateIN(po.poDate)}</td>
                    <td className="px-3 py-2.5 font-medium text-slate-900 max-w-[190px] truncate">{po.vendorName}</td>
                    <td className="px-3 py-2.5 font-mono text-slate-600">{po.vendorCode}</td>
                    <td className="px-3 py-2.5 font-mono text-slate-700">{po.plantCode}</td>
                    <td className="px-3 py-2.5 text-slate-600 max-w-[140px] truncate">{po.categorySummary}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{po.totalQty}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatINR(po.taxableAmount)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatINR(gstTotal)}</td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-slate-900">
                      {formatINR(po.totalPoValue)}
                    </td>
                    <td className="px-3 py-2.5 tabular-nums text-slate-600">{formatDateIN(po.expectedDeliveryDate)}</td>
                    <td className="px-3 py-2.5 text-slate-600">{po.createdByName}</td>
                    <td className="px-3 py-2.5"><StatusTag status={po.approvalStatus} /></td>
                    <td className="px-3 py-2.5"><StatusTag status={po.deliveryStatus} /></td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectPoId(po.id);
                            setMode('detail');
                          }}
                          className="p-1 text-slate-500 hover:text-blue-600"
                          title="View Details"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {canEditRow && (
                          <button
                            type="button"
                            onClick={() => openEditForm(po, false)}
                            className="p-1 text-slate-500 hover:text-blue-600"
                            title="Edit PO"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canCreateOrEdit && (
                          <button
                            type="button"
                            onClick={() => openEditForm(po, true)}
                            className="p-1 text-slate-500 hover:text-slate-800"
                            title="Duplicate PO"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canCancelRow && (
                          <button
                            type="button"
                            onClick={() => setCancelTarget(po)}
                            className="p-1 text-slate-400 hover:text-red-600"
                            title="Cancel PO"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredPos.length === 0 && (
                <tr>
                  <td colSpan={15} className="px-4 py-8 text-center text-slate-400">
                    No purchase orders match the selected filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Cancel PO Confirmation Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg max-w-md w-full p-5 space-y-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Cancel Purchase Order {cancelTarget.poNumber}?
                </h3>
                <p className="text-xs text-slate-600 mt-1">
                  This marks the PO as Cancelled in the audit log and locks further dispatch or GRN processing.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
              >
                Keep PO
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={confirmCancelPo}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-md"
              >
                Confirm Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
