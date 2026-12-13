import {
  InvoiceMatchStatus,
  PoApprovalStatus,
  PoLineItem,
  PoTrackingEntry,
  Product,
  RoleCode,
  TaxType,
} from '../types/erp';

export const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

export function validateGSTIN(gstin: string): { valid: boolean; stateCode: string } {
  const clean = gstin.trim().toUpperCase();
  const regex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
  return { valid: regex.test(clean), stateCode: clean.slice(0, 2) };
}

export interface LineDraft {
  productId: string;
  orderedQty: number;
  freeQty: number;
  unitPrice: number;
  discountPct: number;
  gstPct: number;
  receivedQty?: number;
}

export interface CalculatedPoTotals {
  taxType: TaxType;
  items: PoLineItem[];
  grossAmount: number;
  discountAmount: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  freightCharges: number;
  otherCharges: number;
  roundOff: number;
  totalPoValue: number;
  totalQty: number;
  categorySummary: string;
}

export function calculatePoTotals(
  vendorStateCode: string,
  deliveryStateCode: string,
  drafts: LineDraft[],
  productMap: Map<string, Product>,
  freightCharges = 0,
  otherCharges = 0
): CalculatedPoTotals {
  const taxType: TaxType =
    vendorStateCode === deliveryStateCode ? 'INTRA_STATE' : 'INTER_STATE';

  let grossAmount = 0;
  let discountAmount = 0;
  let taxableAmount = 0;
  let cgstAmount = 0;
  let sgstAmount = 0;
  let igstAmount = 0;
  let totalQty = 0;
  const catSet = new Set<string>();

  const items: PoLineItem[] = drafts
    .filter((d) => d.productId && productMap.has(d.productId))
    .map((d) => {
      const prod = productMap.get(d.productId)!;
      const qty = Math.max(0, Number(d.orderedQty || 0));
      const freeQty = Math.max(0, Number(d.freeQty || 0));
      const price = Math.max(0, Number(d.unitPrice || 0));
      const discPct = Math.min(100, Math.max(0, Number(d.discountPct || 0)));
      const gstPct = Number(d.gstPct || 0);

      const lineGross = round2(qty * price);
      const lineDisc = round2((lineGross * discPct) / 100);
      const lineTaxable = round2(lineGross - lineDisc);
      const lineCgst = taxType === 'INTRA_STATE' ? round2((lineTaxable * (gstPct / 2)) / 100) : 0;
      const lineSgst = taxType === 'INTRA_STATE' ? round2((lineTaxable * (gstPct / 2)) / 100) : 0;
      const lineIgst = taxType === 'INTER_STATE' ? round2((lineTaxable * gstPct) / 100) : 0;
      const lineTotal = round2(lineTaxable + lineCgst + lineSgst + lineIgst);

      grossAmount += lineGross;
      discountAmount += lineDisc;
      taxableAmount += lineTaxable;
      cgstAmount += lineCgst;
      sgstAmount += lineSgst;
      igstAmount += lineIgst;
      totalQty += qty;
      catSet.add(prod.categoryName);

      return {
        productId: prod.id,
        sku: prod.sku,
        barcode: prod.barcode,
        productName: prod.name,
        description: prod.description || '',
        categoryName: prod.categoryName,
        brand: prod.brand,
        hsnCode: prod.hsnCode,
        uom: prod.uom,
        size: prod.size || '',
        pattern: prod.pattern || '',
        orderedQty: qty,
        freeQty,
        receivedQty: Number(d.receivedQty || 0),
        unitPrice: price,
        discountPct: discPct,
        gstPct,
        grossValue: lineGross,
        discountAmount: lineDisc,
        taxableValue: lineTaxable,
        cgstAmount: lineCgst,
        sgstAmount: lineSgst,
        igstAmount: lineIgst,
        lineTotal,
      };
    });

  const freight = round2(Math.max(0, Number(freightCharges || 0)));
  const other = round2(Math.max(0, Number(otherCharges || 0)));
  const preRound = taxableAmount + cgstAmount + sgstAmount + igstAmount + freight + other;
  const totalPoValue = Math.round(preRound);
  const roundOff = round2(totalPoValue - preRound);

  return {
    taxType,
    items,
    grossAmount: round2(grossAmount),
    discountAmount: round2(discountAmount),
    taxableAmount: round2(taxableAmount),
    cgstAmount: round2(cgstAmount),
    sgstAmount: round2(sgstAmount),
    igstAmount: round2(igstAmount),
    freightCharges: freight,
    otherCharges: other,
    roundOff,
    totalPoValue,
    totalQty,
    categorySummary: Array.from(catSet).join(', ') || 'General',
  };
}

export type ApprovalWorkflowAction = 'SUBMIT' | 'APPROVE' | 'REJECT' | 'REQUEST_MODIFICATION';

export function canRoleApproveLevel(role: RoleCode, level: number): boolean {
  if (role === 'SUPER_ADMIN') return true;
  if (role === 'PURCHASE_MANAGER' && (level === 1 || level === 2)) return true;
  return false;
}

export function getApprovalStageLabel(level: number): string {
  if (level === 1) return 'Level 1 · Purchase Manager';
  if (level === 2) return 'Level 2 · Senior Manager';
  if (level === 3) return 'Level 3 · Final Approval';
  return 'Draft / Initiator';
}

export function getNextApprovalState(
  currentStatus: PoApprovalStatus,
  currentLevel: number,
  action: ApprovalWorkflowAction,
  actorRole: RoleCode
): { nextStatus: PoApprovalStatus; nextLevel: number; actedLevel: number } {
  if (action === 'SUBMIT') {
    if (!['DRAFT', 'MODIFICATION_REQUESTED'].includes(currentStatus)) {
      throw new Error('Only Draft or Modification Requested POs can be submitted.');
    }
    if (!['SUPER_ADMIN', 'PURCHASE_MANAGER', 'PURCHASE_EXEC'].includes(actorRole)) {
      throw new Error('Your role cannot submit POs for approval.');
    }
    return { nextStatus: 'PENDING_L1', nextLevel: 1, actedLevel: 0 };
  }

  if (!canRoleApproveLevel(actorRole, currentLevel)) {
    throw new Error(`Current role (${actorRole}) cannot act at Approval Level ${currentLevel}.`);
  }

  if (action === 'REJECT') {
    return { nextStatus: 'REJECTED', nextLevel: currentLevel, actedLevel: currentLevel };
  }
  if (action === 'REQUEST_MODIFICATION') {
    return { nextStatus: 'MODIFICATION_REQUESTED', nextLevel: 0, actedLevel: currentLevel };
  }

  if (currentStatus === 'PENDING_L1' && currentLevel === 1) {
    return { nextStatus: 'PENDING_L2', nextLevel: 2, actedLevel: 1 };
  }
  if (currentStatus === 'PENDING_L2' && currentLevel === 2) {
    return { nextStatus: 'PENDING_FINAL', nextLevel: 3, actedLevel: 2 };
  }
  if (currentStatus === 'PENDING_FINAL' && currentLevel === 3) {
    return { nextStatus: 'APPROVED', nextLevel: 3, actedLevel: 3 };
  }

  throw new Error(`Invalid approval transition from ${currentStatus}.`);
}

export function computeTrackingStatus(
  entry: PoTrackingEntry
): 'Not Yet Dispatched' | 'Scheduled' | 'Partially Delivered' | 'Fully Delivered' | 'Delayed' | 'Overdue' {
  if (entry.stillToBeDelivered <= 0) return 'Fully Delivered';
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const delDate = new Date(entry.deliveryDate);
  if (delDate < today && entry.stillToBeDelivered > 0) return 'Overdue';
  if (entry.manualDelayFlag) return 'Delayed';
  if (entry.receivedQty > 0 && entry.stillToBeDelivered > 0) return 'Partially Delivered';
  if (entry.sentToVendor || entry.approvalStatus === 'APPROVED') return 'Scheduled';
  return 'Not Yet Dispatched';
}

export function runThreeWayMatch(params: {
  poItems: PoLineItem[];
  grnAcceptedByProduct: Record<string, number>;
  invoiceLines: Array<{ productId: string; sku: string; billedQty: number; billedRate: number; gstPct: number }>;
  duplicateInvoiceExists: boolean;
}): { status: InvoiceMatchStatus; discrepancies: string[] } {
  const discrepancies: string[] = [];
  if (params.duplicateInvoiceExists) {
    discrepancies.push('Duplicate vendor invoice number already exists for this supplier.');
  }

  let hasExcess = false;
  let hasPrice = false;
  let hasTax = false;
  let hasQty = false;

  for (const line of params.invoiceLines) {
    const poItem = params.poItems.find((p) => p.productId === line.productId);
    if (!poItem) {
      hasExcess = true;
      discrepancies.push(`SKU ${line.sku}: Not present on linked Purchase Order.`);
      continue;
    }

    const accepted = params.grnAcceptedByProduct[line.productId] ?? 0;
    if (line.billedQty > accepted) {
      hasExcess = true;
      discrepancies.push(
        `SKU ${poItem.sku}: Billed qty (${line.billedQty}) exceeds GRN accepted qty (${accepted}).`
      );
    } else if (line.billedQty !== accepted) {
      hasQty = true;
      discrepancies.push(
        `SKU ${poItem.sku}: Billed qty (${line.billedQty}) differs from GRN accepted qty (${accepted}).`
      );
    }

    if (Math.abs(line.billedRate - poItem.unitPrice) > 0.01) {
      hasPrice = true;
      discrepancies.push(
        `SKU ${poItem.sku}: Invoice rate (₹${line.billedRate.toFixed(2)}) ≠ PO rate (₹${poItem.unitPrice.toFixed(2)}).`
      );
    }

    if (line.gstPct !== poItem.gstPct) {
      hasTax = true;
      discrepancies.push(
        `SKU ${poItem.sku}: Invoice GST (${line.gstPct}%) ≠ PO GST (${poItem.gstPct}%).`
      );
    }
  }

  if (discrepancies.length === 0) return { status: 'MATCHED', discrepancies: [] };
  if (hasExcess) return { status: 'EXCESS_BILLING', discrepancies };
  if (hasPrice) return { status: 'PRICE_MISMATCH', discrepancies };
  if (hasTax) return { status: 'TAX_MISMATCH', discrepancies };
  return { status: 'QTY_MISMATCH', discrepancies };
}

// ============================================================
// AUTOMATED STOCK MONITORING & REORDER PO DRAFT ENGINE
// ============================================================
export interface StockAlertItem {
  inventoryId: string;
  productId: string;
  sku: string;
  productName: string;
  categoryName: string;
  uom: string;
  locationType: 'STORE' | 'WAREHOUSE';
  locationId: string;
  plantCode: string;
  locationName: string;
  availableStock: number;
  reservedStock: number;
  inTransitQty: number;
  netEffectiveStock: number;
  reorderLevel: number;
  targetStock: number;
  deficitQty: number;
  suggestedOrderQty: number;
  unitPrice: number;
  gstRate: number;
  severity: 'CRITICAL' | 'LOW';
  preferredVendorId: string;
  preferredVendorName: string;
  preferredVendorCode: string;
}

export interface SuggestedPoDraft {
  suggestionKey: string;
  vendorId: string;
  vendorCode: string;
  vendorName: string;
  locationType: 'STORE' | 'WAREHOUSE';
  locationId: string;
  plantCode: string;
  locationName: string;
  items: StockAlertItem[];
  totalSuggestedQty: number;
  estimatedTaxableValue: number;
  estimatedGstValue: number;
  estimatedPoValue: number;
  highestSeverity: 'CRITICAL' | 'LOW';
}

export function computeReplenishmentSuggestions(params: {
  inventory: Array<{
    id: string;
    productId: string;
    sku: string;
    productName: string;
    uom: string;
    reorderLevel: number;
    locationType: 'STORE' | 'WAREHOUSE';
    locationId: string;
    plantCode: string;
    locationName: string;
    availableStock: number;
    reservedStock: number;
  }>;
  products: Product[];
  vendors: Array<{
    id: string;
    vendorCode: string;
    companyName: string;
    vendorCategory: string;
    productCategories: string[];
    status: string;
  }>;
  purchaseOrders: Array<{
    vendorId: string;
    plantCode: string;
    approvalStatus: PoApprovalStatus;
    deliveryStatus: string;
    items: PoLineItem[];
  }>;
}): { alerts: StockAlertItem[]; drafts: SuggestedPoDraft[] } {
  const productMap = new Map(params.products.map((p) => [p.id, p]));
  const activeVendors = params.vendors.filter((v) => v.status === 'ACTIVE');

  // Calculate open in-transit PO quantities by productId + plantCode (excluding cancelled/rejected/fully delivered)
  const inTransitMap = new Map<string, number>();
  // Track last vendor used per productId
  const lastVendorByProduct = new Map<string, string>();

  for (const po of params.purchaseOrders) {
    if (po.approvalStatus === 'CANCELLED' || po.approvalStatus === 'REJECTED') continue;
    for (const item of po.items) {
      if (!lastVendorByProduct.has(item.productId)) {
        lastVendorByProduct.set(item.productId, po.vendorId);
      }
      if (po.deliveryStatus !== 'FULLY_DELIVERED') {
        const pending = Math.max(0, item.orderedQty - item.receivedQty);
        if (pending > 0) {
          const key = `${item.productId}_${po.plantCode}`;
          inTransitMap.set(key, (inTransitMap.get(key) || 0) + pending);
        }
      }
    }
  }

  const alerts: StockAlertItem[] = [];

  for (const inv of params.inventory) {
    const prod = productMap.get(inv.productId);
    const reorderLevel = prod ? prod.reorderLevel : inv.reorderLevel;
    const moq = prod?.moq ?? 10;
    const inTransitQty = inTransitMap.get(`${inv.productId}_${inv.plantCode}`) || 0;
    const netEffectiveStock = inv.availableStock - inv.reservedStock + inTransitQty;

    // Trigger alert if availableStock <= reorderLevel OR netEffectiveStock <= reorderLevel
    if (inv.availableStock > reorderLevel && netEffectiveStock > reorderLevel) continue;

    // Target replenishment stock = 2x reorderLevel (or reorderLevel + MOQ, whichever is higher)
    const targetStock = Math.max(reorderLevel * 2, reorderLevel + moq);
    const rawDeficit = Math.max(0, targetStock - Math.max(0, netEffectiveStock));
    // If netEffectiveStock is already covered by open POs, still show low stock alert if available <= reorder,
    // and suggest at least MOQ if rawDeficit == 0 & available <= reorderLevel * 0.5
    const suggestedOrderQty =
      rawDeficit > 0
        ? Math.max(moq, Math.ceil(rawDeficit / Math.max(1, Math.min(moq, 5))) * Math.max(1, Math.min(moq, 5)))
        : inv.availableStock <= reorderLevel * 0.5
        ? moq
        : 0;

    // Resolve preferred vendor: historical PO vendor -> category match -> first active vendor
    const histVendorId = lastVendorByProduct.get(inv.productId);
    const matchedVendor =
      activeVendors.find((v) => v.id === histVendorId) ||
      activeVendors.find(
        (v) =>
          prod &&
          (v.vendorCategory === prod.categoryName || v.productCategories.includes(prod.categoryName))
      ) ||
      activeVendors[0];

    if (!matchedVendor) continue;

    const severity: 'CRITICAL' | 'LOW' =
      inv.availableStock <= 0 || inv.availableStock <= Math.floor(reorderLevel * 0.4)
        ? 'CRITICAL'
        : 'LOW';

    alerts.push({
      inventoryId: inv.id,
      productId: inv.productId,
      sku: inv.sku,
      productName: inv.productName,
      categoryName: prod?.categoryName || 'General',
      uom: inv.uom,
      locationType: inv.locationType,
      locationId: inv.locationId,
      plantCode: inv.plantCode,
      locationName: inv.locationName,
      availableStock: inv.availableStock,
      reservedStock: inv.reservedStock,
      inTransitQty,
      netEffectiveStock,
      reorderLevel,
      targetStock,
      deficitQty: Math.max(0, reorderLevel - inv.availableStock),
      suggestedOrderQty,
      unitPrice: prod?.standardPurchasePrice ?? 100,
      gstRate: prod?.gstRate ?? 18,
      severity,
      preferredVendorId: matchedVendor.id,
      preferredVendorName: matchedVendor.companyName,
      preferredVendorCode: matchedVendor.vendorCode,
    });
  }

  alerts.sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === 'CRITICAL' ? -1 : 1;
    return a.availableStock - b.availableStock;
  });

  // Group actionable items (suggestedOrderQty > 0) by vendor + receiving plant into Suggested PO Drafts
  const draftMap = new Map<string, SuggestedPoDraft>();
  for (const alert of alerts) {
    if (alert.suggestedOrderQty <= 0) continue;
    const key = `${alert.preferredVendorId}__${alert.plantCode}`;
    const lineTaxable = round2(alert.suggestedOrderQty * alert.unitPrice);
    const lineGst = round2((lineTaxable * alert.gstRate) / 100);
    const existing = draftMap.get(key);
    if (existing) {
      existing.items.push(alert);
      existing.totalSuggestedQty += alert.suggestedOrderQty;
      existing.estimatedTaxableValue = round2(existing.estimatedTaxableValue + lineTaxable);
      existing.estimatedGstValue = round2(existing.estimatedGstValue + lineGst);
      existing.estimatedPoValue = Math.round(existing.estimatedTaxableValue + existing.estimatedGstValue);
      if (alert.severity === 'CRITICAL') existing.highestSeverity = 'CRITICAL';
    } else {
      draftMap.set(key, {
        suggestionKey: key,
        vendorId: alert.preferredVendorId,
        vendorCode: alert.preferredVendorCode,
        vendorName: alert.preferredVendorName,
        locationType: alert.locationType,
        locationId: alert.locationId,
        plantCode: alert.plantCode,
        locationName: alert.locationName,
        items: [alert],
        totalSuggestedQty: alert.suggestedOrderQty,
        estimatedTaxableValue: lineTaxable,
        estimatedGstValue: lineGst,
        estimatedPoValue: Math.round(lineTaxable + lineGst),
        highestSeverity: alert.severity,
      });
    }
  }

  const drafts = Array.from(draftMap.values()).sort((a, b) => {
    if (a.highestSeverity !== b.highestSeverity) return a.highestSeverity === 'CRITICAL' ? -1 : 1;
    return b.estimatedPoValue - a.estimatedPoValue;
  });

  return { alerts, drafts };
}

