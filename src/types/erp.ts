export type RoleCode =
  | 'SUPER_ADMIN'
  | 'PURCHASE_MANAGER'
  | 'PURCHASE_EXEC'
  | 'STORE_MANAGER'
  | 'WAREHOUSE_MANAGER'
  | 'ACCOUNTS'
  | 'VENDOR';

export const ROLE_LABELS: Record<RoleCode, string> = {
  SUPER_ADMIN: 'Super Admin',
  PURCHASE_MANAGER: 'Purchase Manager',
  PURCHASE_EXEC: 'Purchase Executive',
  STORE_MANAGER: 'Store Manager',
  WAREHOUSE_MANAGER: 'Warehouse Manager',
  ACCOUNTS: 'Accounts Department',
  VENDOR: 'Vendor Portal (Supplier)',
};

export const ROLE_MODULES: Record<RoleCode, string[]> = {
  SUPER_ADMIN: [
    'dashboard',
    'purchase-orders',
    'po-tracking',
    'approvals',
    'requisitions',
    'grn',
    'inventory',
    'vendors',
    'vendor-portal',
    'products',
    'invoices',
    'reports',
    'notifications',
    'users',
  ],
  PURCHASE_MANAGER: [
    'dashboard',
    'purchase-orders',
    'po-tracking',
    'approvals',
    'requisitions',
    'vendors',
    'products',
    'inventory',
    'reports',
    'notifications',
  ],
  PURCHASE_EXEC: [
    'dashboard',
    'purchase-orders',
    'po-tracking',
    'requisitions',
    'vendors',
    'products',
    'notifications',
  ],
  STORE_MANAGER: [
    'dashboard',
    'requisitions',
    'purchase-orders',
    'po-tracking',
    'grn',
    'inventory',
    'notifications',
  ],
  WAREHOUSE_MANAGER: [
    'dashboard',
    'purchase-orders',
    'po-tracking',
    'grn',
    'inventory',
    'notifications',
  ],
  ACCOUNTS: [
    'dashboard',
    'purchase-orders',
    'grn',
    'invoices',
    'vendors',
    'reports',
    'notifications',
  ],
  VENDOR: [
    'vendor-portal',
    'notifications',
  ],
};

export type TaxType = 'INTRA_STATE' | 'INTER_STATE';
export type PoApprovalStatus =
  | 'DRAFT'
  | 'PENDING_L1'
  | 'PENDING_L2'
  | 'PENDING_FINAL'
  | 'APPROVED'
  | 'MODIFICATION_REQUESTED'
  | 'REJECTED'
  | 'CANCELLED';

export type DeliveryStatus =
  | 'NOT_YET_DISPATCHED'
  | 'SCHEDULED'
  | 'PARTIALLY_DELIVERED'
  | 'FULLY_DELIVERED'
  | 'DELAYED'
  | 'OVERDUE';

export type PrPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export type PrStatus =
  | 'DRAFT'
  | 'PENDING_MANAGER'
  | 'MANAGER_APPROVED'
  | 'PURCHASE_REVIEW'
  | 'CONVERTED_TO_PO'
  | 'REJECTED';

export type InvoiceMatchStatus =
  | 'PENDING'
  | 'MATCHED'
  | 'QTY_MISMATCH'
  | 'PRICE_MISMATCH'
  | 'TAX_MISMATCH'
  | 'EXCESS_BILLING';

export type PaymentStatus =
  | 'PENDING'
  | 'UNDER_VERIFICATION'
  | 'APPROVED'
  | 'PARTIALLY_PAID'
  | 'PAID'
  | 'ON_HOLD';

export interface UserProfile {
  uid: string;
  email: string;
  fullName: string;
  role: RoleCode;
  assignedPlant?: string;
  vendorId?: string;
  isActive: boolean;
  orgId: string;
}

export interface ErpUser {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  mobile?: string;
  role: RoleCode;
  assignedPlant?: string;
  vendorId?: string;
  isActive: boolean;
  isDemo?: boolean;
  orgId: string;
}

export interface PlantLocation {
  id: string;
  plantCode: string;
  name: string;
  address: string;
  city: string;
  state: string;
  stateCode: string;
  pinCode: string;
  gstin: string;
  isActive: boolean;
  isDemo?: boolean;
  orgId: string;
}

export interface Category {
  id: string;
  code: string;
  name: string;
  orgId: string;
}

export interface Vendor {
  id: string;
  vendorCode: string;
  companyName: string;
  contactPerson: string;
  mobile: string;
  email: string;
  gstin: string;
  pan: string;
  address: string;
  city: string;
  state: string;
  stateCode: string;
  pinCode: string;
  bankAccountName?: string;
  bankAccountNo?: string;
  bankIfsc?: string;
  bankName?: string;
  paymentTerms: string;
  vendorCategory: string;
  productCategories: string[];
  status: 'ACTIVE' | 'INACTIVE' | 'BLACKLISTED';
  isDemo?: boolean;
  orgId: string;
}

export interface Product {
  id: string;
  sku: string;
  barcode: string;
  name: string;
  description?: string;
  brand: string;
  categoryId: string;
  categoryName: string;
  subcategory?: string;
  hsnCode: string;
  uom: string;
  size?: string;
  pattern?: string;
  standardPurchasePrice: number;
  gstRate: number;
  moq: number;
  reorderLevel: number;
  status: 'ACTIVE' | 'INACTIVE';
  isDemo?: boolean;
  orgId: string;
}

export interface RequisitionItem {
  productId: string;
  sku: string;
  productName: string;
  uom: string;
  requiredQty: number;
  notes?: string;
}

export interface PurchaseRequisition {
  id: string;
  prNumber: string;
  requestDate: string;
  storeId: string;
  storeName: string;
  plantCode: string;
  department: string;
  requestedByUid: string;
  requestedByName: string;
  requiredDeliveryDate: string;
  priority: PrPriority;
  reason: string;
  status: PrStatus;
  items: RequisitionItem[];
  approvedByName?: string;
  approvedAt?: string;
  linkedPoId?: string;
  isDemo?: boolean;
  orgId: string;
}

export interface PoLineItem {
  productId: string;
  sku: string;
  barcode: string;
  productName: string;
  description?: string;
  categoryName: string;
  brand: string;
  hsnCode: string;
  uom: string;
  size?: string;
  pattern?: string;
  orderedQty: number;
  freeQty: number;
  receivedQty: number;
  unitPrice: number;
  discountPct: number;
  gstPct: number;
  grossValue: number;
  discountAmount: number;
  taxableValue: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  lineTotal: number;
}

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  poDate: string;
  requisitionId?: string;
  vendorId: string;
  vendorName: string;
  vendorCode: string;
  vendorGstin: string;
  vendorStateCode: string;
  locationType: 'STORE' | 'WAREHOUSE';
  locationId: string;
  plantCode: string;
  locationName: string;
  department: string;
  buyerName: string;
  billingAddress: string;
  deliveryAddress: string;
  deliveryStateCode: string;
  expectedDeliveryDate: string;
  paymentTerms: string;
  deliveryTerms?: string;
  taxType: TaxType;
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
  specialInstructions?: string;
  deliveryConditions?: string;
  qualityRequirements?: string;
  packagingInstructions?: string;
  remarks?: string;
  attachmentNames?: string[];
  approvalStatus: PoApprovalStatus;
  currentApprovalLevel: number;
  deliveryStatus: DeliveryStatus;
  sentToVendorAt?: string;
  createdByUid: string;
  createdByName: string;
  items: PoLineItem[];
  isDemo?: boolean;
  orgId: string;
}

export interface ApprovalHistoryItem {
  id: string;
  poId: string;
  poNumber: string;
  approvalLevel: number;
  approverUid: string;
  approverName: string;
  approverRole: string;
  action: 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'MODIFICATION_REQUESTED' | 'SENT_TO_VENDOR' | 'CANCELLED';
  comments?: string;
  actedAt?: { seconds: number; nanoseconds: number } | string;
}

export interface PoTrackingEntry {
  id: string;
  poId: string;
  poNumber: string;
  poItemIndex: number;
  vendorId?: string;
  plantReceiving: string;
  vendorSupplyingPlant: string;
  plantCode: string;
  deliveryDate: string;
  appDate?: string;
  materialGroup: string;
  eanUpc: string;
  shortText: string;
  sku: string;
  sp?: string;
  size?: string;
  pattern?: string;
  scheduledQty: number;
  receivedQty: number;
  stillToBeDelivered: number;
  remarks?: string;
  customFields?: Record<string, string>;
  manualDelayFlag?: boolean;
  approvalStatus: string;
  sentToVendor: boolean;
  isDemo?: boolean;
  orgId: string;
}

export interface RegisterFieldConfig {
  id: string;
  fieldKey: string;
  displayLabel: string;
  meaningNote: string;
  isVisible: boolean;
  sortOrder: number;
  isCore: boolean;
  orgId: string;
}

export interface GrnItem {
  productId: string;
  sku: string;
  productName: string;
  uom: string;
  orderedQty: number;
  receivedQty: number;
  acceptedQty: number;
  rejectedQty: number;
  damagedQty: number;
  shortageQty: number;
  qcRemarks?: string;
}

export interface GoodsReceiptNote {
  id: string;
  grnNumber: string;
  poId: string;
  poNumber: string;
  vendorId: string;
  vendorName: string;
  plantCode: string;
  locationName: string;
  receiptDate: string;
  receivedByUid: string;
  receivedByName: string;
  challanNumber?: string;
  vehicleNumber?: string;
  inspectionRemarks?: string;
  attachmentNames?: string[];
  status: 'COMPLETED' | 'CANCELLED';
  totalOrderedQty: number;
  totalReceivedQty: number;
  totalAcceptedQty: number;
  totalRejectedQty: number;
  totalDamagedQty: number;
  totalShortageQty: number;
  items: GrnItem[];
  isDemo?: boolean;
  orgId: string;
}

export interface InventoryRecord {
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
  orderedStock: number;
  receivedStock: number;
  reservedStock: number;
  isDemo?: boolean;
  orgId: string;
}

export interface InventoryTransaction {
  id: string;
  inventoryId: string;
  sku: string;
  productName: string;
  plantCode: string;
  txnType: 'STOCK_IN_GRN' | 'STOCK_OUT' | 'ADJUSTMENT_PLUS' | 'ADJUSTMENT_MINUS';
  quantity: number;
  referenceType: string;
  referenceCode: string;
  remarks?: string;
  createdByUid: string;
  createdByName: string;
  createdAt?: { seconds: number } | string;
}

export interface InvoiceItem {
  productId: string;
  sku: string;
  productName: string;
  billedQty: number;
  billedRate: number;
  gstPct: number;
  taxAmount: number;
  lineTotal: number;
}

export interface VendorInvoice {
  id: string;
  internalRef: string;
  vendorInvoiceNo: string;
  vendorId: string;
  vendorName: string;
  poId: string;
  poNumber: string;
  grnId: string;
  grnNumber: string;
  invoiceDate: string;
  dueDate: string;
  basicAmount: number;
  gstAmount: number;
  totalAmount: number;
  paidAmount: number;
  matchStatus: InvoiceMatchStatus;
  matchDiscrepancies: string[];
  paymentStatus: PaymentStatus;
  verifiedByName: string;
  items: InvoiceItem[];
  isDemo?: boolean;
  orgId: string;
}

export interface PaymentRecord {
  id: string;
  invoiceId: string;
  internalRef: string;
  vendorName: string;
  paymentRef: string;
  paymentDate: string;
  amountPaid: number;
  paymentMode: string;
  remarks?: string;
  recordedByUid: string;
  recordedByName: string;
}

export interface AppNotification {
  id: string;
  userId: string;
  eventType: string;
  title: string;
  message: string;
  entityType?: string;
  entityId?: string;
  isRead: boolean;
  createdAt?: { seconds: number } | string;
}

export interface AuditLog {
  id: string;
  userId: string;
  userName: string;
  userRole: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt?: { seconds: number } | string;
}

export interface SystemMeta {
  seeded: boolean;
  poSeq: number;
  prSeq: number;
  grnSeq: number;
  invSeq: number;
  orgId: string;
}
