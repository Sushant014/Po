import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Unsubscribe,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAP_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
  ORG_ID,
} from './firebase';
import {
  AppNotification,
  ApprovalHistoryItem,
  AuditLog,
  Category,
  DeliveryStatus,
  ErpUser,
  GoodsReceiptNote,
  GrnItem,
  InventoryRecord,
  InventoryTransaction,
  PaymentRecord,
  PlantLocation,
  PoApprovalStatus,
  PoTrackingEntry,
  Product,
  PurchaseOrder,
  PurchaseRequisition,
  RegisterFieldConfig,
  RoleCode,
  SystemMeta,
  UserProfile,
  Vendor,
  VendorInvoice,
} from '../types/erp';
import {
  ApprovalWorkflowAction,
  calculatePoTotals,
  getNextApprovalState,
  LineDraft,
  round2,
  runThreeWayMatch,
  StockAlertItem,
  SuggestedPoDraft,
} from './procurementEngine';
import {
  DEMO_CATEGORIES,
  DEMO_ERP_USERS,
  DEMO_PO_PLAN,
  DEMO_PR_SPECS,
  DEMO_PRODUCT_TUPLES,
  DEMO_STORES,
  DEMO_VENDORS,
  DEMO_WAREHOUSES,
  makeDateFromOffset,
} from './demoSeedData';

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

async function nextSequence(field: 'poSeq' | 'prSeq' | 'grnSeq' | 'invSeq'): Promise<number> {
  const metaRef = doc(db, 'meta', 'erpCounters');
  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(metaRef);
      if (!snap.exists()) {
        const initial: Record<string, unknown> = {
          seeded: false,
          poSeq: field === 'poSeq' ? 1 : 0,
          prSeq: field === 'prSeq' ? 1 : 0,
          grnSeq: field === 'grnSeq' ? 1 : 0,
          invSeq: field === 'invSeq' ? 1 : 0,
          orgId: ORG_ID,
          updatedAt: serverTimestamp(),
        };
        tx.set(metaRef, initial);
        return 1;
      }
      const data = snap.data() as SystemMeta;
      const nextVal = (data[field] || 0) + 1;
      tx.update(metaRef, { [field]: nextVal, updatedAt: serverTimestamp() });
      return nextVal;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'meta/erpCounters');
  }
}

export function emailToInviteKey(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
}

export async function ensureUserProfile(): Promise<UserProfile> {
  const u = auth.currentUser;
  if (!u) throw new Error('Not authenticated');
  const userRef = doc(db, 'users', u.uid);
  const normalizedEmail = (u.email || '').trim().toLowerCase();
  const isBootAdmin = normalizedEmail === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();

  // Check if Super Admin pre-assigned a role (e.g. VENDOR + vendorId) for this email
  let invite: {
    fullName?: string;
    role: RoleCode;
    assignedPlant?: string;
    vendorId?: string;
    isActive: boolean;
  } | null = null;

  if (!isBootAdmin && normalizedEmail) {
    try {
      const invSnap = await getDoc(doc(db, 'roleInvites', emailToInviteKey(normalizedEmail)));
      if (invSnap.exists()) {
        const d = invSnap.data();
        invite = {
          fullName: typeof d.fullName === 'string' ? d.fullName : undefined,
          role: d.role as RoleCode,
          assignedPlant: typeof d.assignedPlant === 'string' ? d.assignedPlant : '',
          vendorId: typeof d.vendorId === 'string' ? d.vendorId : '',
          isActive: d.isActive !== false,
        };
      }
    } catch {
      // Fall back cleanly if no invite document is readable
    }
  }

  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const existing = snap.data() as UserProfile;
      if (
        !isBootAdmin &&
        invite &&
        (existing.role !== invite.role ||
          (existing.vendorId || '') !== (invite.vendorId || '') ||
          existing.isActive !== invite.isActive)
      ) {
        const synced = {
          fullName: invite.fullName || existing.fullName,
          role: invite.role,
          assignedPlant: invite.assignedPlant || '',
          vendorId: invite.vendorId || '',
          isActive: invite.isActive,
          updatedAt: serverTimestamp(),
        };
        await updateDoc(userRef, synced);
        return {
          ...existing,
          fullName: synced.fullName,
          role: synced.role,
          assignedPlant: synced.assignedPlant,
          vendorId: synced.vendorId,
          isActive: synced.isActive,
        };
      }
      return existing;
    }

    const role: RoleCode = isBootAdmin ? 'SUPER_ADMIN' : invite?.role || 'PURCHASE_EXEC';
    const vendorId = isBootAdmin ? '' : invite?.vendorId || '';
    const assignedPlant = isBootAdmin
      ? 'HQ-MUM'
      : invite?.assignedPlant ?? (role === 'VENDOR' ? 'PORTAL' : 'DC-BWD01');
    const isActive = isBootAdmin ? true : invite ? invite.isActive : true;
    const fullName = invite?.fullName || u.displayName || u.email?.split('@')[0] || 'ERP User';

    const profile = {
      uid: u.uid,
      email: u.email || 'user@bharatiretail.demo',
      fullName,
      role,
      assignedPlant,
      vendorId,
      isActive,
      orgId: ORG_ID,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(userRef, profile);
    if (isBootAdmin) {
      await setDoc(doc(db, 'admins', u.uid), {
        uid: u.uid,
        email: profile.email,
        grantedBy: 'bootstrap',
        createdAt: serverTimestamp(),
      });
    }
    return {
      uid: profile.uid,
      email: profile.email,
      fullName: profile.fullName,
      role: profile.role,
      assignedPlant: profile.assignedPlant,
      vendorId: profile.vendorId,
      isActive: profile.isActive,
      orgId: profile.orgId,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${u.uid}`);
  }
}

export async function logAudit(
  action: string,
  entityType: string,
  entityId: string,
  summary: string,
  role: RoleCode
) {
  const u = auth.currentUser;
  if (!u) return;
  const id = makeId('aud');
  try {
    await setDoc(doc(db, 'auditLogs', id), {
      userId: u.uid,
      userName: u.displayName || u.email || 'ERP User',
      userRole: role,
      action,
      entityType,
      entityId,
      summary: summary.slice(0, 390),
      orgId: ORG_ID,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `auditLogs/${id}`);
  }
}

export async function pushNotification(
  targetUid: string,
  eventType: string,
  title: string,
  message: string,
  entityType?: string,
  entityId?: string
) {
  const id = makeId('ntf');
  try {
    await setDoc(doc(db, 'notifications', id), {
      userId: targetUid,
      eventType,
      title: title.slice(0, 155),
      message: message.slice(0, 490),
      entityType: entityType || '',
      entityId: entityId || '',
      isRead: false,
      orgId: ORG_ID,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `notifications/${id}`);
  }
}

export interface ErpDataSnapshot {
  meta: SystemMeta | null;
  stores: PlantLocation[];
  warehouses: PlantLocation[];
  categories: Category[];
  vendors: Vendor[];
  products: Product[];
  requisitions: PurchaseRequisition[];
  purchaseOrders: PurchaseOrder[];
  poTracking: PoTrackingEntry[];
  registerConfigs: RegisterFieldConfig[];
  grns: GoodsReceiptNote[];
  inventory: InventoryRecord[];
  inventoryTransactions: InventoryTransaction[];
  invoices: VendorInvoice[];
  payments: PaymentRecord[];
  notifications: AppNotification[];
  erpUsers: ErpUser[];
  auditLogs: AuditLog[];
}

async function fetchOrgCollection<T>(colName: string, maxDocs = 200): Promise<T[]> {
  try {
    const q = query(collection(db, colName), where('orgId', '==', ORG_ID), limit(maxDocs));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as T);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colName);
  }
}

export async function loadAllErpData(
  isAdminUser: boolean,
  canViewPayments: boolean,
  vendorScopeId?: string
): Promise<ErpDataSnapshot> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Not authenticated');

  const notifPromise = getDocs(
    query(collection(db, 'notifications'), where('userId', '==', uid), limit(60))
  )
    .then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() }) as AppNotification))
    .catch((e) => handleFirestoreError(e, OperationType.LIST, 'notifications'));

  // Vendor-scoped data loader: strictly queries ONLY documents matching vendorScopeId
  if (vendorScopeId) {
    if (vendorScopeId === '__unassigned__') {
      const notifications = await notifPromise;
      return {
        meta: { seeded: true, poSeq: 0, prSeq: 0, grnSeq: 0, invSeq: 0, orgId: ORG_ID },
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
        notifications,
        erpUsers: [],
        auditLogs: [],
      };
    }
    const [vendorSnap, poSnap, trackSnap, grnSnap, invSnap, notifications] = await Promise.all([
      getDoc(doc(db, 'vendors', vendorScopeId)).catch((e) =>
        handleFirestoreError(e, OperationType.GET, `vendors/${vendorScopeId}`)
      ),
      getDocs(
        query(
          collection(db, 'purchaseOrders'),
          where('orgId', '==', ORG_ID),
          where('vendorId', '==', vendorScopeId),
          where('approvalStatus', '==', 'APPROVED'),
          limit(100)
        )
      ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'purchaseOrders')),
      getDocs(
        query(
          collection(db, 'poTracking'),
          where('orgId', '==', ORG_ID),
          where('vendorId', '==', vendorScopeId),
          limit(200)
        )
      ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'poTracking')),
      getDocs(
        query(
          collection(db, 'grns'),
          where('orgId', '==', ORG_ID),
          where('vendorId', '==', vendorScopeId),
          limit(100)
        )
      ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'grns')),
      getDocs(
        query(
          collection(db, 'invoices'),
          where('orgId', '==', ORG_ID),
          where('vendorId', '==', vendorScopeId),
          limit(100)
        )
      ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'invoices')),
      notifPromise,
    ]);

    const vendors = vendorSnap.exists() ? ([{ id: vendorSnap.id, ...vendorSnap.data() }] as Vendor[]) : [];
    const purchaseOrders = poSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }) as PurchaseOrder)
      .sort((a, b) => b.poDate.localeCompare(a.poDate));
    const poTracking = trackSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }) as PoTrackingEntry)
      .sort((a, b) => a.deliveryDate.localeCompare(b.deliveryDate));
    const grns = grnSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }) as GoodsReceiptNote)
      .sort((a, b) => b.receiptDate.localeCompare(a.receiptDate));
    const invoices = invSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }) as VendorInvoice)
      .sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate));

    return {
      meta: { seeded: true, poSeq: 0, prSeq: 0, grnSeq: 0, invSeq: 0, orgId: ORG_ID },
      stores: [],
      warehouses: [],
      categories: [],
      vendors,
      products: [],
      requisitions: [],
      purchaseOrders,
      poTracking,
      registerConfigs: [],
      grns,
      inventory: [],
      inventoryTransactions: [],
      invoices,
      payments: [],
      notifications,
      erpUsers: [],
      auditLogs: [],
    };
  }

  const metaPromise = getDoc(doc(db, 'meta', 'erpCounters'))
    .then((s) => (s.exists() ? (s.data() as SystemMeta) : null))
    .catch((e) => handleFirestoreError(e, OperationType.GET, 'meta/erpCounters'));

  const [
    meta,
    stores,
    warehouses,
    categories,
    vendors,
    products,
    requisitions,
    purchaseOrders,
    poTracking,
    registerConfigs,
    grns,
    inventory,
    inventoryTransactions,
    invoices,
    notifications,
    payments,
    erpUsers,
    auditLogs,
  ] = await Promise.all([
    metaPromise,
    fetchOrgCollection<PlantLocation>('stores', 30),
    fetchOrgCollection<PlantLocation>('warehouses', 20),
    fetchOrgCollection<Category>('categories', 30),
    fetchOrgCollection<Vendor>('vendors', 100),
    fetchOrgCollection<Product>('products', 200),
    fetchOrgCollection<PurchaseRequisition>('requisitions', 100),
    fetchOrgCollection<PurchaseOrder>('purchaseOrders', 150),
    fetchOrgCollection<PoTrackingEntry>('poTracking', 300),
    fetchOrgCollection<RegisterFieldConfig>('registerConfigs', 30),
    fetchOrgCollection<GoodsReceiptNote>('grns', 150),
    fetchOrgCollection<InventoryRecord>('inventory', 200),
    fetchOrgCollection<InventoryTransaction>('inventoryTransactions', 100),
    fetchOrgCollection<VendorInvoice>('invoices', 150),
    notifPromise,
    canViewPayments ? fetchOrgCollection<PaymentRecord>('payments', 100) : Promise.resolve([]),
    isAdminUser ? fetchOrgCollection<ErpUser>('erpUsers', 100) : Promise.resolve([]),
    isAdminUser ? fetchOrgCollection<AuditLog>('auditLogs', 80) : Promise.resolve([]),
  ]);

  purchaseOrders.sort((a, b) => b.poDate.localeCompare(a.poDate) || b.poNumber.localeCompare(a.poNumber));
  poTracking.sort((a, b) => a.deliveryDate.localeCompare(b.deliveryDate));
  grns.sort((a, b) => b.receiptDate.localeCompare(a.receiptDate));
  invoices.sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate));
  requisitions.sort((a, b) => b.requestDate.localeCompare(a.requestDate));
  registerConfigs.sort((a, b) => a.sortOrder - b.sortOrder);

  return {
    meta,
    stores,
    warehouses,
    categories,
    vendors,
    products,
    requisitions,
    purchaseOrders,
    poTracking,
    registerConfigs,
    grns,
    inventory,
    inventoryTransactions,
    invoices,
    payments,
    notifications,
    erpUsers,
    auditLogs,
  };
}

// Guarded One-Time Demo Dataset Initializer (runs ONLY when explicitly clicked by user and meta.seeded !== true)
export async function seedDemoDataset(activeRole: RoleCode): Promise<void> {
  const u = auth.currentUser;
  if (!u) throw new Error('Sign in required to initialize data.');

  const metaRef = doc(db, 'meta', 'erpCounters');
  const existingMeta = await getDoc(metaRef);
  if (existingMeta.exists() && existingMeta.data().seeded === true) {
    return;
  }

  const ts = serverTimestamp();
  type SeedBatchCollector = {
    set: (ref: ReturnType<typeof doc>, data: Record<string, unknown>) => void;
  };
  const batch1Masters: Array<(batch: SeedBatchCollector) => void> = [];
  const batch2Orders: Array<(batch: SeedBatchCollector) => void> = [];
  const batch3Fulfillment: Array<(batch: SeedBatchCollector) => void> = [];
  const batch4Accounting: Array<(batch: SeedBatchCollector) => void> = [];
  const batch5Payments: Array<(batch: SeedBatchCollector) => void> = [];

  // 1. Register configs (SP & App. Date retained labels)
  batch1Masters.push((b) =>
    b.set(doc(db, 'registerConfigs', 'cfg-app-date'), {
      fieldKey: 'app_date',
      displayLabel: 'App. Date',
      meaningNote: 'Application / Appointment Date for dock unloading slot (retained label; configurable).',
      isVisible: true,
      sortOrder: 7,
      isCore: true,
      orgId: ORG_ID,
      updatedAt: ts,
    })
  );
  batch1Masters.push((b) =>
    b.set(doc(db, 'registerConfigs', 'cfg-sp'), {
      fieldKey: 'sp',
      displayLabel: 'SP',
      meaningNote: 'Supplying Plant / Selling Price / Special Pack code (retained label; configurable by admin).',
      isVisible: true,
      sortOrder: 12,
      isCore: true,
      orgId: ORG_ID,
      updatedAt: ts,
    })
  );

  // 2. Stores, Warehouses, Categories, Vendors, Staff (strip local id before writing)
  DEMO_STORES.forEach(({ id, ...rest }) => {
    batch1Masters.push((b) => b.set(doc(db, 'stores', id), { ...rest, isActive: true, isDemo: true, orgId: ORG_ID, createdAt: ts }));
  });
  DEMO_WAREHOUSES.forEach(({ id, ...rest }) => {
    batch1Masters.push((b) => b.set(doc(db, 'warehouses', id), { ...rest, isActive: true, isDemo: true, orgId: ORG_ID, createdAt: ts }));
  });
  DEMO_CATEGORIES.forEach(({ id, ...rest }) => {
    batch1Masters.push((b) => b.set(doc(db, 'categories', id), { ...rest, orgId: ORG_ID, createdAt: ts }));
  });
  DEMO_VENDORS.forEach(({ id, ...rest }) => {
    batch1Masters.push((b) =>
      b.set(doc(db, 'vendors', id), {
        ...rest,
        bankAccountName: rest.companyName,
        productCategories: [rest.vendorCategory],
        status: 'ACTIVE',
        isDemo: true,
        orgId: ORG_ID,
        createdAt: ts,
        updatedAt: ts,
      })
    );
  });
  DEMO_ERP_USERS.forEach((eu) => {
    batch1Masters.push((b) =>
      b.set(doc(db, 'erpUsers', eu.id), {
        employeeCode: eu.employeeCode,
        fullName: eu.fullName,
        email: eu.email,
        mobile: eu.mobile,
        role: eu.role,
        assignedPlant: eu.assignedPlant,
        isActive: true,
        isDemo: true,
        orgId: ORG_ID,
        createdAt: ts,
        updatedAt: ts,
      })
    );
  });

  // 3. 50 Products
  const productObjects: Product[] = DEMO_PRODUCT_TUPLES.map((t, idx) => {
    const id = `prod-${String(idx + 1).padStart(3, '0')}`;
    const prod: Product = {
      id,
      sku: t[0],
      barcode: t[1],
      name: t[2],
      description: `${t[2]} — ${t[3]} retail pack (Demo)`,
      brand: t[3],
      categoryId: t[4],
      categoryName: t[5],
      subcategory: t[5],
      hsnCode: t[6],
      uom: t[7],
      size: t[8],
      pattern: t[9],
      standardPurchasePrice: t[10],
      gstRate: t[11],
      moq: t[12],
      reorderLevel: t[13],
      status: 'ACTIVE',
      isDemo: true,
      orgId: ORG_ID,
    };
    batch1Masters.push((b) =>
      b.set(doc(db, 'products', id), {
        sku: prod.sku,
        barcode: prod.barcode,
        name: prod.name,
        description: prod.description,
        brand: prod.brand,
        categoryId: prod.categoryId,
        categoryName: prod.categoryName,
        subcategory: prod.subcategory,
        hsnCode: prod.hsnCode,
        uom: prod.uom,
        size: prod.size,
        pattern: prod.pattern,
        standardPurchasePrice: prod.standardPurchasePrice,
        gstRate: prod.gstRate,
        moq: prod.moq,
        reorderLevel: prod.reorderLevel,
        status: prod.status,
        isDemo: true,
        orgId: ORG_ID,
        createdAt: ts,
        updatedAt: ts,
      })
    );
    return prod;
  });

  const prodMap = new Map(productObjects.map((p) => [p.id, p]));

  // 4. 5 Purchase Requisitions
  DEMO_PR_SPECS.forEach((spec, idx) => {
    const store = DEMO_STORES[spec.storeIdx];
    const prod = productObjects[spec.prodIdx];
    batch2Orders.push((b) =>
      b.set(doc(db, 'requisitions', spec.id), {
        prNumber: spec.prNumber,
        requestDate: makeDateFromOffset(-(10 - idx)),
        storeId: store.id,
        storeName: store.name,
        plantCode: store.plantCode,
        department: spec.department,
        requestedByUid: u.uid,
        requestedByName: 'Suresh Iyer (Demo)',
        requiredDeliveryDate: makeDateFromOffset(6 + idx),
        priority: spec.priority,
        reason: spec.reason,
        status: spec.status,
        items: [{ productId: prod.id, sku: prod.sku, productName: prod.name, uom: prod.uom, requiredQty: spec.qty }],
        approvedByName: spec.status === 'MANAGER_APPROVED' || spec.status === 'CONVERTED_TO_PO' ? 'Priya Nair (Demo)' : '',
        linkedPoId: spec.status === 'CONVERTED_TO_PO' ? 'po-2026-0001' : '',
        isDemo: true,
        orgId: ORG_ID,
        createdAt: ts,
        updatedAt: ts,
      })
    );
  });

  // 5. 25 Purchase Orders + PO Tracking Register + Approval History + GRNs + Inventory + Invoices
  let grnSeq = 0;
  let invSeq = 0;
  const invAccumulator = new Map<string, { prod: Product; locType: 'STORE' | 'WAREHOUSE'; locId: string; plantCode: string; locName: string; avail: number; ord: number; rec: number }>();

  DEMO_PO_PLAN.forEach((plan, i) => {
    const poNum = `PO-2026-${String(i + 1).padStart(4, '0')}`;
    const poId = `po-2026-${String(i + 1).padStart(4, '0')}`;
    const vendor = DEMO_VENDORS[i % DEMO_VENDORS.length];
    const useWarehouse = i % 3 === 0;
    const dest = useWarehouse ? DEMO_WAREHOUSES[i % DEMO_WAREHOUSES.length] : DEMO_STORES[i % DEMO_STORES.length];
    const poDate = makeDateFromOffset(-plan.poDaysAgo);
    const deliveryDate = makeDateFromOffset(plan.deliveryOffset);

    const p1 = productObjects[(i * 2) % productObjects.length];
    const p2 = productObjects[(i * 2 + 1) % productObjects.length];

    const q1 = 40 + (i % 5) * 15;
    const q2 = 30 + (i % 4) * 10;
    const r1 = plan.delivery === 'FULLY_DELIVERED' ? q1 : plan.delivery === 'PARTIALLY_DELIVERED' ? Math.floor(q1 * 0.5) : 0;
    const r2 = plan.delivery === 'FULLY_DELIVERED' ? q2 : plan.delivery === 'PARTIALLY_DELIVERED' ? Math.floor(q2 * 0.6) : 0;

    const drafts: LineDraft[] = [
      { productId: p1.id, orderedQty: q1, freeQty: i % 5 === 0 ? 2 : 0, unitPrice: p1.standardPurchasePrice, discountPct: i % 4 === 0 ? 2 : 0, gstPct: p1.gstRate, receivedQty: r1 },
      { productId: p2.id, orderedQty: q2, freeQty: 0, unitPrice: p2.standardPurchasePrice, discountPct: 0, gstPct: p2.gstRate, receivedQty: r2 },
    ];

    const calc = calculatePoTotals(vendor.stateCode, dest.stateCode, drafts, prodMap, i % 2 === 0 ? 500 : 0, 0);

    batch2Orders.push((b) =>
      b.set(doc(db, 'purchaseOrders', poId), {
        poNumber: poNum,
        poDate,
        requisitionId: i === 0 ? 'pr-2026-0001' : '',
        vendorId: vendor.id,
        vendorName: vendor.companyName,
        vendorCode: vendor.vendorCode,
        vendorGstin: vendor.gstin,
        vendorStateCode: vendor.stateCode,
        locationType: useWarehouse ? 'WAREHOUSE' : 'STORE',
        locationId: dest.id,
        plantCode: dest.plantCode,
        locationName: dest.name,
        department: vendor.vendorCategory,
        buyerName: 'Amit Kulkarni (Demo)',
        billingAddress: 'BharatiRetail Corporate HQ, Lower Parel, Mumbai - 400013',
        deliveryAddress: `${dest.name}, ${dest.address}, ${dest.city}, ${dest.state} - ${dest.pinCode}`,
        deliveryStateCode: dest.stateCode,
        expectedDeliveryDate: deliveryDate,
        paymentTerms: vendor.paymentTerms,
        deliveryTerms: 'Door Delivery (FOR Destination)',
        taxType: calc.taxType,
        grossAmount: calc.grossAmount,
        discountAmount: calc.discountAmount,
        taxableAmount: calc.taxableAmount,
        cgstAmount: calc.cgstAmount,
        sgstAmount: calc.sgstAmount,
        igstAmount: calc.igstAmount,
        freightCharges: calc.freightCharges,
        otherCharges: calc.otherCharges,
        roundOff: calc.roundOff,
        totalPoValue: calc.totalPoValue,
        totalQty: calc.totalQty,
        categorySummary: calc.categorySummary,
        specialInstructions: 'Maintain minimum 75% shelf-life on arrival. Attach GST tax invoice.',
        deliveryConditions: 'Unload at Gate 2 receiving bay with prior dock appointment.',
        qualityRequirements: 'Zero damaged cartons; batch & MRP stickers must be legible.',
        packagingInstructions: 'Standard master corrugated shippers with barcode label.',
        remarks: plan.delivery === 'OVERDUE' ? 'Follow-up escalated with supplier logistics desk (Demo)' : 'Demonstration procurement order',
        attachmentNames: [],
        approvalStatus: plan.approval,
        currentApprovalLevel: plan.level,
        deliveryStatus: plan.delivery,
        sentToVendorAt: plan.approval === 'APPROVED' ? poDate : '',
        createdByUid: u.uid,
        createdByName: 'Amit Kulkarni (Demo)',
        items: calc.items,
        isDemo: true,
        orgId: ORG_ID,
        createdAt: ts,
        updatedAt: ts,
      })
    );

    // Approval History subcollection
    if (plan.approval !== 'DRAFT') {
      batch3Fulfillment.push((b) =>
        b.set(doc(db, 'purchaseOrders', poId, 'approvalHistory', `hist-${i}-sub`), {
          poId,
          poNumber: poNum,
          approvalLevel: 0,
          approverUid: u.uid,
          approverName: 'Amit Kulkarni (Demo)',
          approverRole: 'Purchase Executive',
          action: 'SUBMITTED',
          comments: 'Submitted for multi-level procurement approval.',
          orgId: ORG_ID,
          actedAt: ts,
        })
      );
    }
    if (plan.approval === 'APPROVED') {
      batch3Fulfillment.push((b) =>
        b.set(doc(db, 'purchaseOrders', poId, 'approvalHistory', `hist-${i}-l1`), {
          poId,
          poNumber: poNum,
          approvalLevel: 1,
          approverUid: u.uid,
          approverName: 'Priya Nair (Demo)',
          approverRole: 'Purchase Manager',
          action: 'APPROVED',
          comments: 'Rates verified against approved vendor rate contract.',
          orgId: ORG_ID,
          actedAt: ts,
        })
      );
      batch3Fulfillment.push((b) =>
        b.set(doc(db, 'purchaseOrders', poId, 'approvalHistory', `hist-${i}-l3`), {
          poId,
          poNumber: poNum,
          approvalLevel: 3,
          approverUid: u.uid,
          approverName: 'Rajesh Sharma (Demo)',
          approverRole: 'Super Admin',
          action: 'APPROVED',
          comments: 'Final approval granted for vendor dispatch.',
          orgId: ORG_ID,
          actedAt: ts,
        })
      );
    }

    // PO Tracking Register rows (1 per PO line, synchronized)
    calc.items.forEach((it, lineIdx) => {
      const trkId = `trk-${i + 1}-${lineIdx + 1}`;
      const pending = Math.max(it.orderedQty - it.receivedQty, 0);
      batch3Fulfillment.push((b) =>
        b.set(doc(db, 'poTracking', trkId), {
          poId,
          poNumber: poNum,
          poItemIndex: lineIdx,
          vendorId: vendor.id,
          plantReceiving: dest.plantCode,
          vendorSupplyingPlant: `${vendor.companyName} (${vendor.vendorCode})`,
          plantCode: dest.plantCode,
          deliveryDate,
          appDate: makeDateFromOffset(plan.deliveryOffset - 1),
          materialGroup: it.categoryName,
          eanUpc: it.barcode,
          shortText: it.productName,
          sku: it.sku,
          sp: calc.taxType === 'INTRA_STATE' ? 'SP-INTRA' : 'SP-INTER',
          size: it.size || 'STD',
          pattern: it.pattern || 'Standard',
          scheduledQty: it.orderedQty,
          receivedQty: it.receivedQty,
          stillToBeDelivered: pending,
          remarks:
            plan.delivery === 'OVERDUE'
              ? 'Transporter delayed — escalated with vendor'
              : plan.delivery === 'PARTIALLY_DELIVERED'
              ? 'Part lot received; balance scheduled'
              : plan.delivery === 'FULLY_DELIVERED'
              ? 'GRN completed'
              : 'Scheduled per store replenishment plan',
          customFields: {},
          manualDelayFlag: plan.delivery === 'DELAYED',
          approvalStatus: plan.approval,
          sentToVendor: plan.approval === 'APPROVED',
          isDemo: true,
          orgId: ORG_ID,
          createdAt: ts,
          updatedAt: ts,
        })
      );
    });

    // GRN + Inventory + Invoices for Delivered / Partially Delivered POs
    if (plan.delivery === 'FULLY_DELIVERED' || plan.delivery === 'PARTIALLY_DELIVERED') {
      grnSeq += 1;
      const grnNumber = `GRN-2026-${String(grnSeq).padStart(4, '0')}`;
      const grnId = `grn-2026-${String(grnSeq).padStart(4, '0')}`;
      const grnItems: GrnItem[] = calc.items.map((it) => ({
        productId: it.productId,
        sku: it.sku,
        productName: it.productName,
        uom: it.uom,
        orderedQty: it.orderedQty,
        receivedQty: it.receivedQty,
        acceptedQty: it.receivedQty,
        rejectedQty: 0,
        damagedQty: 0,
        shortageQty: Math.max(it.orderedQty - it.receivedQty, 0),
        qcRemarks: 'QC Passed — packaging & expiry verified',
      }));

      const totOrd = grnItems.reduce((s, x) => s + x.orderedQty, 0);
      const totRec = grnItems.reduce((s, x) => s + x.receivedQty, 0);
      const totShort = grnItems.reduce((s, x) => s + x.shortageQty, 0);

      batch3Fulfillment.push((b) =>
        b.set(doc(db, 'grns', grnId), {
          grnNumber,
          poId,
          poNumber: poNum,
          vendorId: vendor.id,
          vendorName: vendor.companyName,
          plantCode: dest.plantCode,
          locationName: dest.name,
          receiptDate: makeDateFromOffset(Math.min(-1, plan.deliveryOffset + 1)),
          receivedByUid: u.uid,
          receivedByName: 'Vikram Deshmukh (Demo)',
          challanNumber: `CHLN-${202600 + grnSeq}`,
          vehicleNumber: `MH-04-DK-${4810 + grnSeq}`,
          inspectionRemarks: 'Batch QC checked against PO specs (Demo)',
          attachmentNames: [`Challan_${grnNumber}.pdf`],
          status: 'COMPLETED',
          totalOrderedQty: totOrd,
          totalReceivedQty: totRec,
          totalAcceptedQty: totRec,
          totalRejectedQty: 0,
          totalDamagedQty: 0,
          totalShortageQty: totShort,
          items: grnItems,
          isDemo: true,
          orgId: ORG_ID,
          createdAt: ts,
        })
      );

      // Accumulate inventory records
      calc.items.forEach((it) => {
        const invKey = `${it.productId}_${dest.plantCode}`;
        const prev = invAccumulator.get(invKey);
        const prod = prodMap.get(it.productId)!;
        if (prev) {
          prev.avail += it.receivedQty;
          prev.ord += it.orderedQty;
          prev.rec += it.receivedQty;
        } else {
          invAccumulator.set(invKey, {
            prod,
            locType: useWarehouse ? 'WAREHOUSE' : 'STORE',
            locId: dest.id,
            plantCode: dest.plantCode,
            locName: dest.name,
            avail: it.receivedQty,
            ord: it.orderedQty,
            rec: it.receivedQty,
          });
        }
      });

      // Sample Vendor Invoices for first 4 GRNs (Paid, Approved Matched, Under Verification, Excess Billing Mismatch)
      if (invSeq < 4) {
        invSeq += 1;
        const internalRef = `INV-2026-${String(invSeq).padStart(4, '0')}`;
        const invId = `inv-2026-${String(invSeq).padStart(4, '0')}`;
        const isMismatch = invSeq === 3;
        const invItems = calc.items.map((it, idx) => {
          const bQty = isMismatch && idx === 0 ? it.receivedQty + 4 : it.receivedQty;
          const taxable = round2(bQty * it.unitPrice);
          const tax = round2((taxable * it.gstPct) / 100);
          return {
            productId: it.productId,
            sku: it.sku,
            productName: it.productName,
            billedQty: bQty,
            billedRate: it.unitPrice,
            gstPct: it.gstPct,
            taxAmount: tax,
            lineTotal: round2(taxable + tax),
          };
        });
        const basic = round2(invItems.reduce((s, x) => s + x.billedQty * x.billedRate, 0));
        const gst = round2(invItems.reduce((s, x) => s + x.taxAmount, 0));
        const total = round2(basic + gst);
        const isPaid = invSeq === 1;

        batch4Accounting.push((b) =>
          b.set(doc(db, 'invoices', invId), {
            internalRef,
            vendorInvoiceNo: `VINV/26-27/${700 + invSeq}`,
            vendorId: vendor.id,
            vendorName: vendor.companyName,
            poId,
            poNumber: poNum,
            grnId,
            grnNumber,
            invoiceDate: makeDateFromOffset(-4 + invSeq),
            dueDate: makeDateFromOffset(26 + invSeq),
            basicAmount: basic,
            gstAmount: gst,
            totalAmount: total,
            paidAmount: isPaid ? total : 0,
            matchStatus: isMismatch ? 'EXCESS_BILLING' : 'MATCHED',
            matchDiscrepancies: isMismatch
              ? [`SKU ${calc.items[0].sku}: Billed qty (${calc.items[0].receivedQty + 4}) exceeds GRN accepted qty (${calc.items[0].receivedQty}).`]
              : [],
            paymentStatus: isPaid ? 'PAID' : isMismatch ? 'ON_HOLD' : invSeq === 2 ? 'APPROVED' : 'UNDER_VERIFICATION',
            verifiedByName: 'Neha Agarwal (Demo)',
            items: invItems,
            isDemo: true,
            orgId: ORG_ID,
            createdAt: ts,
            updatedAt: ts,
          })
        );

        if (isPaid) {
          batch5Payments.push((b) =>
            b.set(doc(db, 'payments', `pay-2026-0001`), {
              invoiceId: invId,
              internalRef,
              vendorName: vendor.companyName,
              paymentRef: 'UTR-HDFC2609184421',
              paymentDate: makeDateFromOffset(-1),
              amountPaid: total,
              paymentMode: 'NEFT',
              remarks: 'Settled post 3-Way Match verification (Demo)',
              recordedByUid: u.uid,
              recordedByName: 'Neha Agarwal (Demo)',
              orgId: ORG_ID,
              createdAt: ts,
            })
          );
        }
      }
    }
  });

  // Add a few low-stock inventory items so Low Stock alerts are demonstrable
  [12, 19, 27].forEach((idx) => {
    const prod = productObjects[idx];
    const dest = DEMO_WAREHOUSES[0];
    const key = `${prod.id}_${dest.plantCode}`;
    if (!invAccumulator.has(key)) {
      invAccumulator.set(key, {
        prod,
        locType: 'WAREHOUSE',
        locId: dest.id,
        plantCode: dest.plantCode,
        locName: dest.name,
        avail: Math.max(4, Math.floor(prod.reorderLevel * 0.4)),
        ord: prod.reorderLevel,
        rec: Math.max(4, Math.floor(prod.reorderLevel * 0.4)),
      });
    }
  });

  invAccumulator.forEach((val, key) => {
    batch3Fulfillment.push((b) =>
      b.set(doc(db, 'inventory', key), {
        productId: val.prod.id,
        sku: val.prod.sku,
        productName: val.prod.name,
        uom: val.prod.uom,
        reorderLevel: val.prod.reorderLevel,
        locationType: val.locType,
        locationId: val.locId,
        plantCode: val.plantCode,
        locationName: val.locName,
        availableStock: val.avail,
        orderedStock: val.ord,
        receivedStock: val.rec,
        reservedStock: Math.min(5, Math.floor(val.avail * 0.1)),
        isDemo: true,
        orgId: ORG_ID,
        updatedAt: ts,
      })
    );
  });

  // Notifications for current signed-in user
  const seedNotifs = [
    { id: 'ntf-demo-1', eventType: 'PO_PENDING_APPROVAL', title: '7 Purchase Orders Pending Multi-Level Approval', message: 'PO-2026-0013 through PO-2026-0019 await Level 1, Level 2, or Final approval.', entityType: 'PURCHASE_ORDER', entityId: 'po-2026-0013' },
    { id: 'ntf-demo-2', eventType: 'DELIVERY_OVERDUE', title: '2 Overdue Vendor Deliveries Flagged', message: 'PO-2026-0006 and PO-2026-0007 have passed expected delivery date. Review in PO Tracking Register.', entityType: 'PO_TRACKING', entityId: 'po-2026-0006' },
    { id: 'ntf-demo-3', eventType: 'INVOICE_MISMATCH', title: '3-Way Match Exception on INV-2026-0003', message: 'Excess billing detected against GRN accepted quantities. Payment automatically placed On Hold.', entityType: 'INVOICE', entityId: 'inv-2026-0003' },
    { id: 'ntf-demo-4', eventType: 'LOW_STOCK', title: 'Reorder Level Reached on Warehouse SKUs', message: '3 products in DC-BWD01 are below minimum reorder threshold.', entityType: 'INVENTORY', entityId: '' },
  ];
  seedNotifs.forEach((n) => {
    batch4Accounting.push((b) =>
      b.set(doc(db, 'notifications', n.id), {
        userId: u.uid,
        eventType: n.eventType,
        title: n.title,
        message: n.message,
        entityType: n.entityType,
        entityId: n.entityId,
        isRead: false,
        orgId: ORG_ID,
        createdAt: ts,
      })
    );
  });

  // Meta sentinel & counters
  batch5Payments.push((b) =>
    b.set(metaRef, {
      seeded: true,
      poSeq: 25,
      prSeq: 5,
      grnSeq,
      invSeq,
      orgId: ORG_ID,
      updatedAt: ts,
    })
  );

  // Audit Log
  batch5Payments.push((b) =>
    b.set(doc(db, 'auditLogs', 'aud-demo-init'), {
      userId: u.uid,
      userName: u.displayName || u.email || 'Admin',
      userRole: activeRole,
      action: 'INITIALIZE_DEMO_DATASET',
      entityType: 'SYSTEM',
      entityId: 'erpCounters',
      summary: 'Initialized Indian retail procurement demonstration dataset (10 vendors, 50 SKUs, 5 stores, 2 DCs, 25 POs).',
      orgId: ORG_ID,
      createdAt: ts,
    })
  );

  const isAppendOnlyPath = (path: string) =>
    path.includes('/approvalHistory/') || path.startsWith('payments/') || path.startsWith('auditLogs/');

  const runStage = async (name: string, ops: Array<(batch: SeedBatchCollector) => void>) => {
    const writes: Array<{ ref: ReturnType<typeof doc>; data: Record<string, unknown> }> = [];
    const collector: SeedBatchCollector = {
      set: (ref, data) => {
        writes.push({ ref, data });
      },
    };
    ops.forEach((fn) => fn(collector));
    // Execute as independent setDoc calls in parallel pools of 5 so each document gets its own
    // Firestore Security Rules expression & exists() quota and re-runs remain idempotent.
    for (let i = 0; i < writes.length; i += 5) {
      const slice = writes.slice(i, i + 5);
      await Promise.all(
        slice.map(async (w) => {
          try {
            if (isAppendOnlyPath(w.ref.path)) {
              const existingSnap = await getDoc(w.ref);
              if (existingSnap.exists()) return;
            }
            try {
              await setDoc(w.ref, w.data);
            } catch (firstErr) {
              const msg = firstErr instanceof Error ? firstErr.message : String(firstErr);
              if (msg.toLowerCase().includes('permission')) {
                await new Promise((r) => setTimeout(r, 1200));
                await setDoc(w.ref, w.data);
              } else {
                throw firstErr;
              }
            }
          } catch (error) {
            handleFirestoreError(error, OperationType.WRITE, `seed/${name}/${w.ref.path}`);
          }
        })
      );
    }
  };

  // Commit in strict referential-integrity order so Firestore exists() rules verify parents first
  await runStage('masters', batch1Masters);
  await runStage('orders', batch2Orders);
  await runStage('fulfillment', batch3Fulfillment);
  await runStage('accounting', batch4Accounting);
  await runStage('payments_and_meta', batch5Payments);
}

// ============================================================
// PURCHASE ORDER MUTATIONS
// ============================================================
export async function savePurchaseOrder(params: {
  existingPo?: PurchaseOrder;
  vendor: Vendor;
  locationType: 'STORE' | 'WAREHOUSE';
  location: PlantLocation;
  department: string;
  buyerName: string;
  billingAddress: string;
  expectedDeliveryDate: string;
  paymentTerms: string;
  deliveryTerms: string;
  freightCharges: number;
  otherCharges: number;
  specialInstructions: string;
  deliveryConditions: string;
  qualityRequirements: string;
  packagingInstructions: string;
  remarks: string;
  attachmentNames: string[];
  requisitionId?: string;
  submitForApproval: boolean;
  drafts: LineDraft[];
  productMap: Map<string, Product>;
  activeRole: RoleCode;
}): Promise<string> {
  const u = auth.currentUser;
  if (!u) throw new Error('Not signed in');

  const calc = calculatePoTotals(
    params.vendor.stateCode,
    params.location.stateCode,
    params.drafts,
    params.productMap,
    params.freightCharges,
    params.otherCharges
  );
  if (calc.items.length === 0) throw new Error('Add at least one valid product line.');

  const isEdit = Boolean(params.existingPo);
  const seq = isEdit ? 0 : await nextSequence('poSeq');
  const year = new Date().getFullYear();
  const poNumber = isEdit ? params.existingPo!.poNumber : `PO-${year}-${String(seq).padStart(4, '0')}`;
  const poId = isEdit ? params.existingPo!.id : `po-${year}-${String(seq).padStart(4, '0')}`;
  const approvalStatus: PoApprovalStatus = params.submitForApproval ? 'PENDING_L1' : 'DRAFT';
  const currentApprovalLevel = params.submitForApproval ? 1 : 0;
  const ts = serverTimestamp();

  const poPayload = {
    poNumber,
    poDate: isEdit ? params.existingPo!.poDate : makeDateFromOffset(0),
    requisitionId: params.requisitionId || params.existingPo?.requisitionId || '',
    vendorId: params.vendor.id,
    vendorName: params.vendor.companyName,
    vendorCode: params.vendor.vendorCode,
    vendorGstin: params.vendor.gstin,
    vendorStateCode: params.vendor.stateCode,
    locationType: params.locationType,
    locationId: params.location.id,
    plantCode: params.location.plantCode,
    locationName: params.location.name,
    department: params.department.trim() || params.vendor.vendorCategory,
    buyerName: params.buyerName.trim() || u.displayName || 'Buyer',
    billingAddress: params.billingAddress.trim(),
    deliveryAddress: `${params.location.name}, ${params.location.address}, ${params.location.city}, ${params.location.state} - ${params.location.pinCode}`,
    deliveryStateCode: params.location.stateCode,
    expectedDeliveryDate: params.expectedDeliveryDate,
    paymentTerms: params.paymentTerms.trim() || params.vendor.paymentTerms,
    deliveryTerms: params.deliveryTerms.trim(),
    taxType: calc.taxType,
    grossAmount: calc.grossAmount,
    discountAmount: calc.discountAmount,
    taxableAmount: calc.taxableAmount,
    cgstAmount: calc.cgstAmount,
    sgstAmount: calc.sgstAmount,
    igstAmount: calc.igstAmount,
    freightCharges: calc.freightCharges,
    otherCharges: calc.otherCharges,
    roundOff: calc.roundOff,
    totalPoValue: calc.totalPoValue,
    totalQty: calc.totalQty,
    categorySummary: calc.categorySummary,
    specialInstructions: params.specialInstructions.slice(0, 490),
    deliveryConditions: params.deliveryConditions.slice(0, 490),
    qualityRequirements: params.qualityRequirements.slice(0, 490),
    packagingInstructions: params.packagingInstructions.slice(0, 490),
    remarks: params.remarks.slice(0, 490),
    attachmentNames: params.attachmentNames.slice(0, 10),
    approvalStatus,
    currentApprovalLevel,
    deliveryStatus: isEdit ? params.existingPo!.deliveryStatus : ('NOT_YET_DISPATCHED' as DeliveryStatus),
    sentToVendorAt: isEdit ? params.existingPo!.sentToVendorAt || '' : '',
    createdByUid: isEdit ? params.existingPo!.createdByUid : u.uid,
    createdByName: isEdit ? params.existingPo!.createdByName : u.displayName || u.email || 'User',
    items: calc.items,
    isDemo: isEdit ? Boolean(params.existingPo!.isDemo) : false,
    orgId: ORG_ID,
    updatedAt: ts,
  };

  try {
    if (isEdit) {
      await updateDoc(doc(db, 'purchaseOrders', poId), poPayload);
      // Sync existing tracking entries for this PO (delete unreceived & recreate individually)
      const existingTracks = await getDocs(
        query(collection(db, 'poTracking'), where('orgId', '==', ORG_ID), where('poId', '==', poId), limit(60))
      );
      await Promise.all(
        existingTracks.docs
          .filter((d) => (d.data().receivedQty || 0) === 0)
          .map((d) => deleteDoc(d.ref))
      );
      await Promise.all(
        calc.items.map((it, idx) =>
          setDoc(doc(db, 'poTracking', makeId('trk')), {
            poId,
            poNumber,
            poItemIndex: idx,
            vendorId: params.vendor.id,
            plantReceiving: params.location.plantCode,
            vendorSupplyingPlant: `${params.vendor.companyName} (${params.vendor.vendorCode})`,
            plantCode: params.location.plantCode,
            deliveryDate: params.expectedDeliveryDate,
            appDate: '',
            materialGroup: it.categoryName,
            eanUpc: it.barcode,
            shortText: it.productName,
            sku: it.sku,
            sp: calc.taxType === 'INTRA_STATE' ? 'SP-INTRA' : 'SP-INTER',
            size: it.size || '',
            pattern: it.pattern || '',
            scheduledQty: it.orderedQty,
            receivedQty: 0,
            stillToBeDelivered: it.orderedQty,
            remarks: params.remarks.slice(0, 490),
            customFields: {},
            manualDelayFlag: false,
            approvalStatus,
            sentToVendor: false,
            isDemo: false,
            orgId: ORG_ID,
            createdAt: ts,
            updatedAt: ts,
          })
        )
      );
    } else {
      await setDoc(doc(db, 'purchaseOrders', poId), { ...poPayload, createdAt: ts });
      await Promise.all(
        calc.items.map((it, idx) =>
          setDoc(doc(db, 'poTracking', makeId('trk')), {
            poId,
            poNumber,
            poItemIndex: idx,
            vendorId: params.vendor.id,
            plantReceiving: params.location.plantCode,
            vendorSupplyingPlant: `${params.vendor.companyName} (${params.vendor.vendorCode})`,
            plantCode: params.location.plantCode,
            deliveryDate: params.expectedDeliveryDate,
            appDate: '',
            materialGroup: it.categoryName,
            eanUpc: it.barcode,
            shortText: it.productName,
            sku: it.sku,
            sp: calc.taxType === 'INTRA_STATE' ? 'SP-INTRA' : 'SP-INTER',
            size: it.size || '',
            pattern: it.pattern || '',
            scheduledQty: it.orderedQty,
            receivedQty: 0,
            stillToBeDelivered: it.orderedQty,
            remarks: params.remarks.slice(0, 490),
            customFields: {},
            manualDelayFlag: false,
            approvalStatus,
            sentToVendor: false,
            isDemo: false,
            orgId: ORG_ID,
            createdAt: ts,
            updatedAt: ts,
          })
        )
      );
      if (params.requisitionId) {
        await updateDoc(doc(db, 'requisitions', params.requisitionId), {
          status: 'CONVERTED_TO_PO',
          linkedPoId: poId,
          updatedAt: ts,
        });
      }
    }

    if (params.submitForApproval) {
      await setDoc(doc(db, 'purchaseOrders', poId, 'approvalHistory', makeId('hist')), {
        poId,
        poNumber,
        approvalLevel: 0,
        approverUid: u.uid,
        approverName: u.displayName || u.email || 'User',
        approverRole: params.activeRole,
        action: 'SUBMITTED',
        comments: isEdit ? 'Resubmitted for approval after modification.' : 'Submitted for approval.',
        orgId: ORG_ID,
        actedAt: ts,
      });
      await pushNotification(
        u.uid,
        'PO_SUBMITTED',
        `PO Submitted for Approval: ${poNumber}`,
        `${poNumber} (${params.vendor.companyName}) totaling ₹${calc.totalPoValue.toLocaleString('en-IN')} is awaiting Level 1 approval.`,
        'PURCHASE_ORDER',
        poId
      );
    }

    await logAudit(
      isEdit ? 'UPDATE_PO' : 'CREATE_PO',
      'PURCHASE_ORDER',
      poId,
      `${isEdit ? 'Updated' : 'Created'} ${poNumber} for ${params.vendor.companyName} (₹${calc.totalPoValue}).`,
      params.activeRole
    );

    return poId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `purchaseOrders/${poId}`);
  }
}

export async function runPoApprovalAction(
  po: PurchaseOrder,
  action: ApprovalWorkflowAction,
  comments: string,
  activeRole: RoleCode
) {
  const u = auth.currentUser;
  if (!u) throw new Error('Not signed in');
  if (['REJECT', 'REQUEST_MODIFICATION'].includes(action) && !comments.trim()) {
    throw new Error('Comments are required when rejecting or requesting modifications.');
  }

  const transition = getNextApprovalState(po.approvalStatus, po.currentApprovalLevel, action, activeRole);
  const actionMap = {
    SUBMIT: 'SUBMITTED',
    APPROVE: 'APPROVED',
    REJECT: 'REJECTED',
    REQUEST_MODIFICATION: 'MODIFICATION_REQUESTED',
  } as const;

  const ts = serverTimestamp();
  try {
    await updateDoc(doc(db, 'purchaseOrders', po.id), {
      approvalStatus: transition.nextStatus,
      currentApprovalLevel: transition.nextLevel,
      updatedAt: ts,
    });

    await setDoc(doc(db, 'purchaseOrders', po.id, 'approvalHistory', makeId('hist')), {
      poId: po.id,
      poNumber: po.poNumber,
      approvalLevel: transition.actedLevel,
      approverUid: u.uid,
      approverName: u.displayName || u.email || 'Approver',
      approverRole: activeRole,
      action: actionMap[action],
      comments: comments.trim().slice(0, 490),
      orgId: ORG_ID,
      actedAt: ts,
    });

    // Keep linked PO Tracking Register status in sync
    const tracks = await getDocs(
      query(collection(db, 'poTracking'), where('orgId', '==', ORG_ID), where('poId', '==', po.id), limit(60))
    );
    if (!tracks.empty) {
      const batch = writeBatch(db);
      tracks.docs.forEach((d) =>
        batch.update(d.ref, { approvalStatus: transition.nextStatus, updatedAt: ts })
      );
      await batch.commit();
    }

    await pushNotification(
      u.uid,
      `PO_${actionMap[action]}`,
      `${po.poNumber}: ${transition.nextStatus.replaceAll('_', ' ')}`,
      `${u.displayName || u.email} executed ${actionMap[action]} on ${po.poNumber}. ${comments.trim()}`.trim(),
      'PURCHASE_ORDER',
      po.id
    );

    await logAudit(
      `PO_${actionMap[action]}`,
      'PURCHASE_ORDER',
      po.id,
      `${po.poNumber} moved from ${po.approvalStatus} to ${transition.nextStatus}.`,
      activeRole
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `purchaseOrders/${po.id}`);
  }
}

export async function sendPoToVendor(po: PurchaseOrder, activeRole: RoleCode) {
  const u = auth.currentUser;
  if (!u) throw new Error('Not signed in');
  if (po.approvalStatus !== 'APPROVED') throw new Error('Only fully approved POs can be dispatched to vendors.');
  const ts = serverTimestamp();
  try {
    const nextDel: DeliveryStatus = po.deliveryStatus === 'NOT_YET_DISPATCHED' ? 'SCHEDULED' : po.deliveryStatus;
    await updateDoc(doc(db, 'purchaseOrders', po.id), {
      sentToVendorAt: new Date().toISOString().slice(0, 10),
      deliveryStatus: nextDel,
      updatedAt: ts,
    });
    await setDoc(doc(db, 'purchaseOrders', po.id, 'approvalHistory', makeId('hist')), {
      poId: po.id,
      poNumber: po.poNumber,
      approvalLevel: 3,
      approverUid: u.uid,
      approverName: u.displayName || u.email || 'Buyer',
      approverRole: activeRole,
      action: 'SENT_TO_VENDOR',
      comments: `Dispatched to ${po.vendorName}`,
      orgId: ORG_ID,
      actedAt: ts,
    });
    const tracks = await getDocs(
      query(collection(db, 'poTracking'), where('orgId', '==', ORG_ID), where('poId', '==', po.id), limit(60))
    );
    if (!tracks.empty) {
      const b = writeBatch(db);
      tracks.docs.forEach((d) => b.update(d.ref, { sentToVendor: true, updatedAt: ts }));
      await b.commit();
    }
    await logAudit('SEND_PO_TO_VENDOR', 'PURCHASE_ORDER', po.id, `Dispatched ${po.poNumber} to ${po.vendorName}.`, activeRole);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `purchaseOrders/${po.id}`);
  }
}

export async function cancelPurchaseOrder(po: PurchaseOrder, activeRole: RoleCode) {
  const u = auth.currentUser;
  if (!u) throw new Error('Not signed in');
  const ts = serverTimestamp();
  try {
    await updateDoc(doc(db, 'purchaseOrders', po.id), {
      approvalStatus: 'CANCELLED',
      updatedAt: ts,
    });
    await setDoc(doc(db, 'purchaseOrders', po.id, 'approvalHistory', makeId('hist')), {
      poId: po.id,
      poNumber: po.poNumber,
      approvalLevel: po.currentApprovalLevel,
      approverUid: u.uid,
      approverName: u.displayName || u.email || 'User',
      approverRole: activeRole,
      action: 'CANCELLED',
      comments: 'Purchase order cancelled.',
      orgId: ORG_ID,
      actedAt: ts,
    });
    await logAudit('CANCEL_PO', 'PURCHASE_ORDER', po.id, `Cancelled ${po.poNumber}.`, activeRole);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `purchaseOrders/${po.id}`);
  }
}

export async function fetchPoApprovalHistory(poId: string): Promise<ApprovalHistoryItem[]> {
  try {
    const q = query(
      collection(db, 'purchaseOrders', poId, 'approvalHistory'),
      where('orgId', '==', ORG_ID),
      orderBy('actedAt', 'asc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as ApprovalHistoryItem);
  } catch {
    // Fallback without composite index if needed
    try {
      const q = query(
        collection(db, 'purchaseOrders', poId, 'approvalHistory'),
        where('orgId', '==', ORG_ID),
        limit(50)
      );
      const snap = await getDocs(q);
      return snap.docs
        .map((d) => ({ id: d.id, ...d.data() }) as ApprovalHistoryItem)
        .sort((a, b) => {
          const sa = typeof a.actedAt === 'object' && a.actedAt ? a.actedAt.seconds : 0;
          const sb = typeof b.actedAt === 'object' && b.actedAt ? b.actedAt.seconds : 0;
          return sa - sb;
        });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, `purchaseOrders/${poId}/approvalHistory`);
    }
  }
}

// ============================================================
// PO TRACKING REGISTER MUTATIONS
// ============================================================
export async function addPoTrackingSchedule(params: {
  po: PurchaseOrder;
  poItemIndex: number;
  deliveryDate: string;
  appDate: string;
  sp: string;
  size: string;
  pattern: string;
  scheduledQty: number;
  remarks: string;
  activeRole: RoleCode;
}) {
  const item = params.po.items[params.poItemIndex];
  if (!item) throw new Error('Invalid PO line selected.');
  if (params.scheduledQty <= 0) throw new Error('Scheduled quantity must be > 0.');
  const id = makeId('trk');
  const ts = serverTimestamp();
  try {
    await setDoc(doc(db, 'poTracking', id), {
      poId: params.po.id,
      poNumber: params.po.poNumber,
      poItemIndex: params.poItemIndex,
      vendorId: params.po.vendorId,
      plantReceiving: params.po.plantCode,
      vendorSupplyingPlant: `${params.po.vendorName} (${params.po.vendorCode})`,
      plantCode: params.po.plantCode,
      deliveryDate: params.deliveryDate,
      appDate: params.appDate || '',
      materialGroup: item.categoryName,
      eanUpc: item.barcode,
      shortText: item.productName,
      sku: item.sku,
      sp: params.sp || '',
      size: params.size || item.size || '',
      pattern: params.pattern || item.pattern || '',
      scheduledQty: params.scheduledQty,
      receivedQty: 0,
      stillToBeDelivered: params.scheduledQty,
      remarks: params.remarks.slice(0, 490),
      customFields: {},
      manualDelayFlag: false,
      approvalStatus: params.po.approvalStatus,
      sentToVendor: Boolean(params.po.sentToVendorAt),
      isDemo: false,
      orgId: ORG_ID,
      createdAt: ts,
      updatedAt: ts,
    });
    await logAudit('ADD_PO_TRACKING', 'PO_TRACKING', id, `Added split delivery schedule for ${params.po.poNumber} (${item.sku}).`, params.activeRole);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `poTracking/${id}`);
  }
}

export async function updatePoTrackingEntry(
  entry: PoTrackingEntry,
  updates: {
    plantReceiving: string;
    plantCode: string;
    deliveryDate: string;
    appDate: string;
    sp: string;
    size: string;
    pattern: string;
    scheduledQty: number;
    remarks: string;
    manualDelayFlag: boolean;
    customFields: Record<string, string>;
  },
  activeRole: RoleCode
) {
  const stillToBeDelivered = Math.max(updates.scheduledQty - entry.receivedQty, 0);
  try {
    await updateDoc(doc(db, 'poTracking', entry.id), {
      plantReceiving: updates.plantReceiving.trim() || entry.plantReceiving,
      plantCode: updates.plantCode.trim() || entry.plantCode,
      deliveryDate: updates.deliveryDate,
      appDate: updates.appDate || '',
      sp: updates.sp.slice(0, 75),
      size: updates.size.slice(0, 38),
      pattern: updates.pattern.slice(0, 58),
      scheduledQty: updates.scheduledQty,
      stillToBeDelivered,
      remarks: updates.remarks.slice(0, 490),
      manualDelayFlag: updates.manualDelayFlag,
      customFields: updates.customFields,
      updatedAt: serverTimestamp(),
    });
    await logAudit('UPDATE_PO_TRACKING', 'PO_TRACKING', entry.id, `Updated tracking row for ${entry.poNumber} (${entry.sku}).`, activeRole);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `poTracking/${entry.id}`);
  }
}

export async function deletePoTrackingEntry(entry: PoTrackingEntry, activeRole: RoleCode) {
  if (entry.receivedQty > 0) throw new Error('Cannot delete tracking rows that already have received GRN quantities.');
  try {
    await deleteDoc(doc(db, 'poTracking', entry.id));
    await logAudit('DELETE_PO_TRACKING', 'PO_TRACKING', entry.id, `Deleted tracking schedule for ${entry.poNumber}.`, activeRole);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `poTracking/${entry.id}`);
  }
}

export async function saveRegisterFieldConfig(
  fieldKey: string,
  displayLabel: string,
  meaningNote: string,
  isCore: boolean,
  sortOrder = 50
) {
  const cleanKey = fieldKey.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
  const id = cleanKey === 'sp' ? 'cfg-sp' : cleanKey === 'app_date' ? 'cfg-app-date' : `cfg-${cleanKey}`;
  try {
    await setDoc(doc(db, 'registerConfigs', id), {
      fieldKey: cleanKey,
      displayLabel: displayLabel.trim().slice(0, 55),
      meaningNote: meaningNote.trim().slice(0, 290),
      isVisible: true,
      sortOrder,
      isCore,
      orgId: ORG_ID,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `registerConfigs/${id}`);
  }
}

// ============================================================
// GRN & INVENTORY ATOMIC SYNC
// ============================================================
export async function recordGoodsReceiptNote(params: {
  po: PurchaseOrder;
  receiptDate: string;
  challanNumber: string;
  vehicleNumber: string;
  inspectionRemarks: string;
  attachmentNames: string[];
  lines: Array<{
    productId: string;
    receivedQty: number;
    acceptedQty: number;
    rejectedQty: number;
    damagedQty: number;
    qcRemarks: string;
  }>;
  existingTracking: PoTrackingEntry[];
  existingInventory: InventoryRecord[];
  productMap: Map<string, Product>;
  activeRole: RoleCode;
}): Promise<string> {
  const u = auth.currentUser;
  if (!u) throw new Error('Not signed in');
  if (params.po.approvalStatus !== 'APPROVED') {
    throw new Error('GRN can only be recorded against a fully Approved Purchase Order.');
  }

  const validLines = params.lines.filter((l) => l.receivedQty > 0);
  if (validLines.length === 0) throw new Error('Enter received quantity (> 0) for at least one SKU.');

  for (const l of validLines) {
    if (l.acceptedQty + l.rejectedQty + l.damagedQty > l.receivedQty) {
      throw new Error('Accepted + Rejected + Damaged cannot exceed Received Quantity.');
    }
  }

  const seq = await nextSequence('grnSeq');
  const year = new Date().getFullYear();
  const grnNumber = `GRN-${year}-${String(seq).padStart(4, '0')}`;
  const grnId = `grn-${year}-${String(seq).padStart(4, '0')}`;
  const ts = serverTimestamp();

  const updatedPoItems = params.po.items.map((poIt) => {
    const line = validLines.find((l) => l.productId === poIt.productId);
    if (!line) return poIt;
    return { ...poIt, receivedQty: poIt.receivedQty + line.receivedQty };
  });

  const grnItems: GrnItem[] = validLines.map((l) => {
    const poIt = params.po.items.find((i) => i.productId === l.productId)!;
    const prevRec = poIt.receivedQty;
    const shortage = Math.max(poIt.orderedQty - (prevRec + l.receivedQty), 0);
    return {
      productId: poIt.productId,
      sku: poIt.sku,
      productName: poIt.productName,
      uom: poIt.uom,
      orderedQty: poIt.orderedQty,
      receivedQty: l.receivedQty,
      acceptedQty: l.acceptedQty,
      rejectedQty: l.rejectedQty,
      damagedQty: l.damagedQty,
      shortageQty: shortage,
      qcRemarks: l.qcRemarks.slice(0, 200),
    };
  });

  const allFull = updatedPoItems.every((i) => i.receivedQty >= i.orderedQty);
  const nextDelStatus: DeliveryStatus = allFull ? 'FULLY_DELIVERED' : 'PARTIALLY_DELIVERED';

  try {
    const batch = writeBatch(db);

    // 1. Create GRN
    batch.set(doc(db, 'grns', grnId), {
      grnNumber,
      poId: params.po.id,
      poNumber: params.po.poNumber,
      vendorId: params.po.vendorId,
      vendorName: params.po.vendorName,
      plantCode: params.po.plantCode,
      locationName: params.po.locationName,
      receiptDate: params.receiptDate,
      receivedByUid: u.uid,
      receivedByName: u.displayName || u.email || 'Receiver',
      challanNumber: params.challanNumber.slice(0, 58),
      vehicleNumber: params.vehicleNumber.slice(0, 28),
      inspectionRemarks: params.inspectionRemarks.slice(0, 490),
      attachmentNames: params.attachmentNames.slice(0, 10),
      status: 'COMPLETED',
      totalOrderedQty: grnItems.reduce((s, i) => s + i.orderedQty, 0),
      totalReceivedQty: grnItems.reduce((s, i) => s + i.receivedQty, 0),
      totalAcceptedQty: grnItems.reduce((s, i) => s + i.acceptedQty, 0),
      totalRejectedQty: grnItems.reduce((s, i) => s + i.rejectedQty, 0),
      totalDamagedQty: grnItems.reduce((s, i) => s + i.damagedQty, 0),
      totalShortageQty: grnItems.reduce((s, i) => s + i.shortageQty, 0),
      items: grnItems,
      isDemo: false,
      orgId: ORG_ID,
      createdAt: ts,
    });

    // 2. Update PO items & deliveryStatus
    batch.update(doc(db, 'purchaseOrders', params.po.id), {
      items: updatedPoItems,
      deliveryStatus: nextDelStatus,
      updatedAt: ts,
    });

    // 3. Synchronize PO Tracking Register pending quantities
    for (const l of validLines) {
      const poIt = params.po.items.find((i) => i.productId === l.productId)!;
      let remToAlloc = l.receivedQty;
      const matchingTracks = params.existingTracking
        .filter((t) => t.poId === params.po.id && t.sku === poIt.sku)
        .sort((a, b) => a.deliveryDate.localeCompare(b.deliveryDate));

      for (const tr of matchingTracks) {
        if (remToAlloc <= 0) break;
        const cap = Math.max(tr.scheduledQty - tr.receivedQty, 0);
        const alloc = Math.min(remToAlloc, cap > 0 ? cap : remToAlloc);
        const nextRec = tr.receivedQty + alloc;
        batch.update(doc(db, 'poTracking', tr.id), {
          receivedQty: nextRec,
          stillToBeDelivered: Math.max(tr.scheduledQty - nextRec, 0),
          updatedAt: ts,
        });
        remToAlloc -= alloc;
      }

      // 4. Update Inventory ONLY by acceptedQty
      if (l.acceptedQty > 0) {
        const invKey = `${poIt.productId}_${params.po.plantCode}`;
        const existingInv = params.existingInventory.find((inv) => inv.id === invKey);
        const prod = params.productMap.get(poIt.productId);
        if (existingInv) {
          batch.update(doc(db, 'inventory', invKey), {
            availableStock: existingInv.availableStock + l.acceptedQty,
            receivedStock: existingInv.receivedStock + l.acceptedQty,
            updatedAt: ts,
          });
        } else {
          batch.set(doc(db, 'inventory', invKey), {
            productId: poIt.productId,
            sku: poIt.sku,
            productName: poIt.productName,
            uom: poIt.uom,
            reorderLevel: prod?.reorderLevel ?? 20,
            locationType: params.po.locationType,
            locationId: params.po.locationId,
            plantCode: params.po.plantCode,
            locationName: params.po.locationName,
            availableStock: l.acceptedQty,
            orderedStock: poIt.orderedQty,
            receivedStock: l.acceptedQty,
            reservedStock: 0,
            isDemo: false,
            orgId: ORG_ID,
            updatedAt: ts,
          });
        }

        batch.set(doc(db, 'inventoryTransactions', makeId('itxn')), {
          inventoryId: invKey,
          sku: poIt.sku,
          productName: poIt.productName,
          plantCode: params.po.plantCode,
          txnType: 'STOCK_IN_GRN',
          quantity: l.acceptedQty,
          referenceType: 'GRN',
          referenceCode: grnNumber,
          remarks: `Accepted receipt from ${params.po.poNumber}`,
          createdByUid: u.uid,
          createdByName: u.displayName || u.email || 'Receiver',
          orgId: ORG_ID,
          createdAt: ts,
        });
      }
    }

    await batch.commit();

    await pushNotification(
      u.uid,
      'GRN_RECORDED',
      `Goods Received: ${grnNumber}`,
      `${grnNumber} recorded against ${params.po.poNumber}. Stock credited for ${grnItems.reduce((s, i) => s + i.acceptedQty, 0)} accepted units.`,
      'GRN',
      grnId
    );
    await logAudit('CREATE_GRN', 'GRN', grnId, `Recorded ${grnNumber} for ${params.po.poNumber} (${nextDelStatus}).`, params.activeRole);
    return grnNumber;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `grns/${grnId}`);
  }
}

export async function postInventoryMovement(params: {
  record: InventoryRecord;
  txnType: 'STOCK_IN_GRN' | 'STOCK_OUT' | 'ADJUSTMENT_PLUS' | 'ADJUSTMENT_MINUS';
  quantity: number;
  remarks: string;
  activeRole: RoleCode;
}) {
  const u = auth.currentUser;
  if (!u) throw new Error('Not signed in');
  const delta = params.txnType === 'ADJUSTMENT_PLUS' || params.txnType === 'STOCK_IN_GRN' ? params.quantity : -params.quantity;
  const nextAvail = params.record.availableStock + delta;
  if (nextAvail < 0) throw new Error('Insufficient available stock for this outward movement.');
  const ts = serverTimestamp();

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'inventory', params.record.id), {
      availableStock: nextAvail,
      updatedAt: ts,
    });
    const txnId = makeId('itxn');
    batch.set(doc(db, 'inventoryTransactions', txnId), {
      inventoryId: params.record.id,
      sku: params.record.sku,
      productName: params.record.productName,
      plantCode: params.record.plantCode,
      txnType: params.txnType,
      quantity: params.quantity,
      referenceType: 'MANUAL_ADJUSTMENT',
      referenceCode: params.txnType,
      remarks: params.remarks.slice(0, 290),
      createdByUid: u.uid,
      createdByName: u.displayName || u.email || 'User',
      orgId: ORG_ID,
      createdAt: ts,
    });
    await batch.commit();

    if (nextAvail <= params.record.reorderLevel) {
      await pushNotification(
        u.uid,
        'LOW_STOCK',
        `Low Stock Alert: ${params.record.sku}`,
        `${params.record.productName} at ${params.record.plantCode} dropped to ${nextAvail} ${params.record.uom} (Reorder: ${params.record.reorderLevel}).`,
        'INVENTORY',
        params.record.id
      );
    }
    await logAudit('INVENTORY_MOVEMENT', 'INVENTORY', params.record.id, `${params.txnType} of ${params.quantity} on ${params.record.sku}.`, params.activeRole);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `inventory/${params.record.id}`);
  }
}

// ============================================================
// REQUISITIONS, VENDORS, PRODUCTS, INVOICES, USERS
// ============================================================
export async function createPurchaseRequisition(params: {
  store: PlantLocation;
  department: string;
  requiredDeliveryDate: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  reason: string;
  items: Array<{ product: Product; requiredQty: number }>;
  activeRole: RoleCode;
}) {
  const u = auth.currentUser;
  if (!u) throw new Error('Not signed in');
  const seq = await nextSequence('prSeq');
  const year = new Date().getFullYear();
  const prNumber = `PR-${year}-${String(seq).padStart(4, '0')}`;
  const prId = `pr-${year}-${String(seq).padStart(4, '0')}`;
  const ts = serverTimestamp();

  try {
    await setDoc(doc(db, 'requisitions', prId), {
      prNumber,
      requestDate: makeDateFromOffset(0),
      storeId: params.store.id,
      storeName: params.store.name,
      plantCode: params.store.plantCode,
      department: params.department.slice(0, 75),
      requestedByUid: u.uid,
      requestedByName: u.displayName || u.email || 'Store Manager',
      requiredDeliveryDate: params.requiredDeliveryDate,
      priority: params.priority,
      reason: params.reason.slice(0, 390),
      status: 'PENDING_MANAGER',
      items: params.items.map((i) => ({
        productId: i.product.id,
        sku: i.product.sku,
        productName: i.product.name,
        uom: i.product.uom,
        requiredQty: i.requiredQty,
      })),
      approvedByName: '',
      linkedPoId: '',
      isDemo: false,
      orgId: ORG_ID,
      createdAt: ts,
      updatedAt: ts,
    });
    await logAudit('CREATE_PR', 'REQUISITION', prId, `Raised ${prNumber} for ${params.store.name}.`, params.activeRole);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `requisitions/${prId}`);
  }
}

export async function transitionRequisition(pr: PurchaseRequisition, nextStatus: PurchaseRequisition['status'], activeRole: RoleCode) {
  const u = auth.currentUser;
  if (!u) throw new Error('Not signed in');
  try {
    await updateDoc(doc(db, 'requisitions', pr.id), {
      status: nextStatus,
      approvedByName: nextStatus === 'MANAGER_APPROVED' ? u.displayName || u.email || 'Manager' : pr.approvedByName || '',
      approvedAt: nextStatus === 'MANAGER_APPROVED' ? makeDateFromOffset(0) : pr.approvedAt || '',
      updatedAt: serverTimestamp(),
    });
    await logAudit('UPDATE_PR_STATUS', 'REQUISITION', pr.id, `${pr.prNumber} moved to ${nextStatus}.`, activeRole);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `requisitions/${pr.id}`);
  }
}

export async function createOrUpdateVendor(vendorData: Omit<Vendor, 'id' | 'orgId'>, existingId?: string, activeRole: RoleCode = 'PURCHASE_MANAGER') {
  const id = existingId || makeId('vnd');
  const ts = serverTimestamp();
  try {
    if (existingId) {
      await updateDoc(doc(db, 'vendors', id), { ...vendorData, updatedAt: ts });
    } else {
      await setDoc(doc(db, 'vendors', id), { ...vendorData, orgId: ORG_ID, createdAt: ts, updatedAt: ts });
    }
    await logAudit(existingId ? 'UPDATE_VENDOR' : 'CREATE_VENDOR', 'VENDOR', id, `${existingId ? 'Updated' : 'Added'} vendor ${vendorData.companyName}.`, activeRole);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `vendors/${id}`);
  }
}

export async function createOrUpdateProduct(productData: Omit<Product, 'id' | 'orgId'>, existingId?: string, activeRole: RoleCode = 'PURCHASE_MANAGER') {
  const id = existingId || makeId('prod');
  const ts = serverTimestamp();
  try {
    if (existingId) {
      await updateDoc(doc(db, 'products', id), { ...productData, updatedAt: ts });
    } else {
      await setDoc(doc(db, 'products', id), { ...productData, orgId: ORG_ID, createdAt: ts, updatedAt: ts });
    }
    await logAudit(existingId ? 'UPDATE_PRODUCT' : 'CREATE_PRODUCT', 'PRODUCT', id, `${existingId ? 'Updated' : 'Added'} SKU ${productData.sku}.`, activeRole);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `products/${id}`);
  }
}

export async function bulkImportProducts(rows: Array<Omit<Product, 'id' | 'orgId'>>, activeRole: RoleCode) {
  const ts = serverTimestamp();
  const allowedGst = [0, 5, 12, 18, 28];
  try {
    const batch = writeBatch(db);
    rows.slice(0, 200).forEach((r, idx) => {
      const id = `prod-imp-${Date.now()}-${idx}`;
      const safeGst = allowedGst.includes(Number(r.gstRate)) ? Number(r.gstRate) : 18;
      batch.set(doc(db, 'products', id), { ...r, gstRate: safeGst, orgId: ORG_ID, createdAt: ts, updatedAt: ts });
    });
    await batch.commit();
    await logAudit('BULK_IMPORT_PRODUCTS', 'PRODUCT', 'bulk', `Imported ${rows.length} products via Excel.`, activeRole);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'products/bulk');
  }
}

export async function createVendorInvoice(params: {
  po: PurchaseOrder;
  grn: GoodsReceiptNote;
  vendorInvoiceNo: string;
  invoiceDate: string;
  dueDate: string;
  lines: Array<{ productId: string; sku: string; productName: string; billedQty: number; billedRate: number; gstPct: number }>;
  existingInvoices: VendorInvoice[];
  activeRole: RoleCode;
}) {
  const u = auth.currentUser;
  if (!u) throw new Error('Not signed in');
  const cleanNo = params.vendorInvoiceNo.trim();
  const duplicate = params.existingInvoices.some(
    (inv) => inv.vendorId === params.po.vendorId && inv.vendorInvoiceNo.toLowerCase() === cleanNo.toLowerCase()
  );
  if (duplicate) throw new Error(`Duplicate vendor invoice "${cleanNo}" detected for ${params.po.vendorName}.`);

  const grnAcceptedByProduct: Record<string, number> = {};
  params.grn.items.forEach((it) => {
    grnAcceptedByProduct[it.productId] = (grnAcceptedByProduct[it.productId] || 0) + it.acceptedQty;
  });

  const match = runThreeWayMatch({
    poItems: params.po.items,
    grnAcceptedByProduct,
    invoiceLines: params.lines,
    duplicateInvoiceExists: false,
  });

  let basicAmount = 0;
  let gstAmount = 0;
  const items = params.lines.map((l) => {
    const taxable = round2(l.billedQty * l.billedRate);
    const tax = round2((taxable * l.gstPct) / 100);
    basicAmount += taxable;
    gstAmount += tax;
    return {
      productId: l.productId,
      sku: l.sku,
      productName: l.productName,
      billedQty: l.billedQty,
      billedRate: l.billedRate,
      gstPct: l.gstPct,
      taxAmount: tax,
      lineTotal: round2(taxable + tax),
    };
  });

  const totalAmount = round2(basicAmount + gstAmount);
  const seq = await nextSequence('invSeq');
  const year = new Date().getFullYear();
  const internalRef = `INV-${year}-${String(seq).padStart(4, '0')}`;
  const invId = `inv-${year}-${String(seq).padStart(4, '0')}`;
  const ts = serverTimestamp();

  try {
    await setDoc(doc(db, 'invoices', invId), {
      internalRef,
      vendorInvoiceNo: cleanNo,
      vendorId: params.po.vendorId,
      vendorName: params.po.vendorName,
      poId: params.po.id,
      poNumber: params.po.poNumber,
      grnId: params.grn.id,
      grnNumber: params.grn.grnNumber,
      invoiceDate: params.invoiceDate,
      dueDate: params.dueDate,
      basicAmount: round2(basicAmount),
      gstAmount: round2(gstAmount),
      totalAmount,
      paidAmount: 0,
      matchStatus: match.status,
      matchDiscrepancies: match.discrepancies.slice(0, 30),
      paymentStatus:
        params.activeRole === 'VENDOR'
          ? match.status === 'MATCHED'
            ? 'UNDER_VERIFICATION'
            : 'ON_HOLD'
          : match.status === 'MATCHED'
          ? 'APPROVED'
          : 'ON_HOLD',
      verifiedByName: u.displayName || u.email || (params.activeRole === 'VENDOR' ? 'Vendor Portal' : 'Accounts'),
      items,
      isDemo: false,
      orgId: ORG_ID,
      createdAt: ts,
      updatedAt: ts,
    });

    if (match.status !== 'MATCHED') {
      await pushNotification(
        u.uid,
        'INVOICE_MISMATCH',
        `3-Way Match Exception: ${internalRef}`,
        `${match.status.replaceAll('_', ' ')} flagged on ${cleanNo} (${params.po.vendorName}).`,
        'INVOICE',
        invId
      );
    }
    await logAudit('CREATE_INVOICE', 'INVOICE', invId, `Logged ${internalRef} (${match.status}) for ${params.po.poNumber}.`, params.activeRole);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `invoices/${invId}`);
  }
}

export async function recordManualPayment(params: {
  invoice: VendorInvoice;
  paymentRef: string;
  paymentDate: string;
  amountPaid: number;
  paymentMode: string;
  remarks: string;
  activeRole: RoleCode;
}) {
  const u = auth.currentUser;
  if (!u) throw new Error('Not signed in');
  if (params.amountPaid <= 0) throw new Error('Payment amount must be > 0.');
  const newPaid = round2(params.invoice.paidAmount + params.amountPaid);
  const nextStatus = newPaid >= params.invoice.totalAmount - 0.01 ? 'PAID' : 'PARTIALLY_PAID';
  const ts = serverTimestamp();

  try {
    const batch = writeBatch(db);
    const payId = makeId('pay');
    batch.set(doc(db, 'payments', payId), {
      invoiceId: params.invoice.id,
      internalRef: params.invoice.internalRef,
      vendorName: params.invoice.vendorName,
      paymentRef: params.paymentRef.trim().slice(0, 75),
      paymentDate: params.paymentDate,
      amountPaid: params.amountPaid,
      paymentMode: params.paymentMode,
      remarks: params.remarks.slice(0, 290),
      recordedByUid: u.uid,
      recordedByName: u.displayName || u.email || 'Accounts',
      orgId: ORG_ID,
      createdAt: ts,
    });
    batch.update(doc(db, 'invoices', params.invoice.id), {
      paidAmount: newPaid,
      paymentStatus: nextStatus,
      verifiedByName: u.displayName || u.email || 'Accounts',
      updatedAt: ts,
    });
    await batch.commit();
    await logAudit('RECORD_PAYMENT', 'INVOICE', params.invoice.id, `Recorded ${params.paymentMode} payment ${params.paymentRef} (₹${params.amountPaid}) on ${params.invoice.internalRef}.`, params.activeRole);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `invoices/${params.invoice.id}`);
  }
}

export async function updateInvoicePaymentStatus(invoice: VendorInvoice, paymentStatus: VendorInvoice['paymentStatus'], activeRole: RoleCode) {
  const u = auth.currentUser;
  if (!u) throw new Error('Not signed in');
  try {
    await updateDoc(doc(db, 'invoices', invoice.id), {
      paymentStatus,
      verifiedByName: u.displayName || u.email || 'Accounts',
      updatedAt: serverTimestamp(),
    });
    await logAudit('UPDATE_INVOICE_STATUS', 'INVOICE', invoice.id, `Set ${invoice.internalRef} payment status to ${paymentStatus}.`, activeRole);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `invoices/${invoice.id}`);
  }
}

export async function markNotificationRead(id: string) {
  try {
    await updateDoc(doc(db, 'notifications', id), { isRead: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${id}`);
  }
}

export async function markAllNotificationsRead(notifs: AppNotification[]) {
  const unread = notifs.filter((n) => !n.isRead);
  if (!unread.length) return;
  try {
    const batch = writeBatch(db);
    unread.forEach((n) => batch.update(doc(db, 'notifications', n.id), { isRead: true }));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'notifications/markAll');
  }
}

export async function saveErpStaffUser(data: Omit<ErpUser, 'id' | 'orgId'>, existingId?: string, activeRole: RoleCode = 'SUPER_ADMIN') {
  const id = existingId || makeId('emp');
  const ts = serverTimestamp();
  const normalizedEmail = data.email.trim().toLowerCase();
  const resolvedVendorId = data.role === 'VENDOR' && data.vendorId ? data.vendorId : '';
  const payload: Record<string, unknown> = {
    employeeCode: data.employeeCode,
    fullName: data.fullName,
    email: normalizedEmail,
    mobile: data.mobile || '',
    role: data.role,
    assignedPlant: data.assignedPlant || '',
    vendorId: resolvedVendorId,
    isActive: data.isActive,
    isDemo: Boolean(data.isDemo),
  };

  try {
    if (existingId) {
      await updateDoc(doc(db, 'erpUsers', id), { ...payload, updatedAt: ts });
    } else {
      await setDoc(doc(db, 'erpUsers', id), { ...payload, orgId: ORG_ID, createdAt: ts, updatedAt: ts });
    }

    // Write pre-assigned role invite so the user gets their exact role & vendorId on first Google sign-in
    if (normalizedEmail) {
      await setDoc(doc(db, 'roleInvites', emailToInviteKey(normalizedEmail)), {
        email: normalizedEmail,
        fullName: data.fullName,
        role: data.role,
        assignedPlant: data.assignedPlant || '',
        vendorId: resolvedVendorId,
        isActive: data.isActive,
        orgId: ORG_ID,
        updatedAt: ts,
      });
    }

    // If a Firebase Auth user profile already exists for this email (case-insensitive), sync role & vendorId immediately
    try {
      const orgUsersSnap = await getDocs(
        query(collection(db, 'users'), where('orgId', '==', ORG_ID), limit(200))
      );
      for (const uDoc of orgUsersSnap.docs) {
        const docEmail = String(uDoc.data().email || '').trim().toLowerCase();
        if (docEmail === normalizedEmail) {
          await updateDoc(uDoc.ref, {
            fullName: data.fullName,
            role: data.role,
            assignedPlant: data.assignedPlant || '',
            vendorId: resolvedVendorId,
            isActive: data.isActive,
            updatedAt: ts,
          });
        }
      }
    } catch {
      // Role invite above will still sync the profile automatically on next sign-in/refresh
    }

    await logAudit(
      existingId ? 'UPDATE_USER' : 'CREATE_USER',
      'ERP_USER',
      id,
      `${existingId ? 'Updated' : 'Created'} user ${data.fullName} (${data.role}${resolvedVendorId ? ` · Vendor ${resolvedVendorId}` : ''}).`,
      activeRole
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `erpUsers/${id}`);
  }
}

// ============================================================
// AUTOMATED STOCK MONITOR ALERTS & 1-CLICK DRAFT PO CREATION
// ============================================================
export async function syncAutomatedStockAlerts(
  alerts: StockAlertItem[],
  existingNotifications: AppNotification[],
  activeRole: RoleCode
): Promise<number> {
  const u = auth.currentUser;
  if (!u || alerts.length === 0) return 0;

  const existingUnreadEntityIds = new Set(
    existingNotifications
      .filter((n) => !n.isRead && (n.eventType === 'LOW_STOCK' || n.eventType === 'CRITICAL_STOCK'))
      .map((n) => n.entityId)
      .filter(Boolean)
  );

  const newAlerts = alerts.filter((a) => !existingUnreadEntityIds.has(a.inventoryId)).slice(0, 10);
  if (newAlerts.length === 0) return 0;

  const ts = serverTimestamp();
  try {
    const batch = writeBatch(db);
    newAlerts.forEach((a) => {
      const id = makeId('ntf');
      batch.set(doc(db, 'notifications', id), {
        userId: u.uid,
        eventType: a.severity === 'CRITICAL' ? 'CRITICAL_STOCK' : 'LOW_STOCK',
        title: `${a.severity === 'CRITICAL' ? 'Critical Stock Alert' : 'Reorder Alert'}: ${a.sku} (${a.plantCode})`,
        message: `${a.productName} at ${a.plantCode} has ${a.availableStock} ${a.uom} available (Reorder Level: ${a.reorderLevel}). Suggested replenishment: ${a.suggestedOrderQty} ${a.uom} from ${a.preferredVendorName}.`,
        entityType: 'INVENTORY',
        entityId: a.inventoryId,
        isRead: false,
        orgId: ORG_ID,
        createdAt: ts,
      });
    });
    await batch.commit();
    await logAudit(
      'AUTO_STOCK_MONITOR_SCAN',
      'INVENTORY',
      'monitor',
      `Automated stock monitor raised ${newAlerts.length} reorder alert(s).`,
      activeRole
    );
    return newAlerts.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'notifications/autoStockAlerts');
  }
}

export async function createDraftPoFromSuggestion(params: {
  suggestion: SuggestedPoDraft;
  vendor: Vendor;
  location: PlantLocation;
  productMap: Map<string, Product>;
  activeRole: RoleCode;
}): Promise<string> {
  const u = auth.currentUser;
  if (!u) throw new Error('Not signed in');
  const drafts: LineDraft[] = params.suggestion.items.map((item) => ({
    productId: item.productId,
    orderedQty: item.suggestedOrderQty,
    freeQty: 0,
    unitPrice: item.unitPrice,
    discountPct: 0,
    gstPct: item.gstRate,
  }));

  const expectedDeliveryDate = makeDateFromOffset(7);
  const poId = await savePurchaseOrder({
    vendor: params.vendor,
    locationType: params.suggestion.locationType,
    location: params.location,
    department: params.vendor.vendorCategory,
    buyerName: u.displayName || u.email || 'Auto-Replenishment',
    billingAddress: 'BharatiRetail Corporate HQ, Lower Parel, Mumbai - 400013',
    expectedDeliveryDate,
    paymentTerms: params.vendor.paymentTerms,
    deliveryTerms: 'Door Delivery (FOR Destination)',
    freightCharges: 0,
    otherCharges: 0,
    specialInstructions: 'Auto-suggested replenishment PO triggered by inventory reorder level monitor.',
    deliveryConditions: 'Priority replenishment dock slot.',
    qualityRequirements: 'Standard QA & minimum 75% shelf-life on arrival.',
    packagingInstructions: 'Standard master corrugated shippers with EAN barcode.',
    remarks: `Auto-generated draft for ${params.suggestion.items.length} below-reorder SKU(s) at ${params.suggestion.plantCode}.`,
    attachmentNames: [],
    submitForApproval: false,
    drafts,
    productMap: params.productMap,
    activeRole: params.activeRole,
  });

  await pushNotification(
    u.uid,
    'AUTO_PO_DRAFT_CREATED',
    `Replenishment Draft PO Created (${params.suggestion.plantCode})`,
    `Draft PO generated for ${params.vendor.companyName} covering ${params.suggestion.items.length} below-reorder SKU(s). Review and submit for approval.`,
    'PURCHASE_ORDER',
    poId
  );

  return poId;
}

// ============================================================
// VENDOR PORTAL MUTATIONS (Supplier-Scoped)
// ============================================================
export async function vendorUpdateTrackingDelivery(
  entry: PoTrackingEntry,
  updates: {
    deliveryDate: string;
    appDate: string;
    remarks: string;
    manualDelayFlag: boolean;
  }
) {
  const u = auth.currentUser;
  if (!u) throw new Error('Not signed in');
  try {
    await updateDoc(doc(db, 'poTracking', entry.id), {
      deliveryDate: updates.deliveryDate,
      appDate: updates.appDate || '',
      remarks: updates.remarks.slice(0, 490),
      manualDelayFlag: updates.manualDelayFlag,
      updatedAt: serverTimestamp(),
    });
    await pushNotification(
      u.uid,
      updates.manualDelayFlag ? 'DELIVERY_DELAYED' : 'DELIVERY_UPDATED',
      `Vendor Delivery Update: ${entry.poNumber} (${entry.sku})`,
      `${entry.vendorSupplyingPlant} updated delivery date to ${updates.deliveryDate}${updates.manualDelayFlag ? ' (Flagged Delayed)' : ''}. ${updates.remarks}`.trim(),
      'PO_TRACKING',
      entry.poId
    );
    await logAudit(
      'VENDOR_DELIVERY_UPDATE',
      'PO_TRACKING',
      entry.id,
      `Supplier updated delivery tracking on ${entry.poNumber} (${entry.sku}) — Date: ${updates.deliveryDate}, Delayed: ${updates.manualDelayFlag}.`,
      'VENDOR'
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `poTracking/${entry.id}`);
  }
}

// ============================================================
// REAL-TIME MULTI-USER FIRESTORE SYNCHRONIZATION
// ============================================================
export function subscribeToErpLiveSync(params: {
  uid: string;
  vendorScopeId?: string;
  onRemoteChange: () => void;
}): Unsubscribe {
  if (params.vendorScopeId === '__unassigned__') {
    return () => {};
  }

  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  const trigger = () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      params.onRemoteChange();
    }, 450);
  };

  const unsubs: Unsubscribe[] = [];
  const attach = (q: ReturnType<typeof query>) => {
    let initialized = false;
    unsubs.push(
      onSnapshot(
        q,
        () => {
          if (!initialized) {
            initialized = true;
            return;
          }
          trigger();
        },
        () => {
          // Silently ignore transient listener disconnect; explicit refresh remains available
        }
      )
    );
  };

  if (params.vendorScopeId) {
    attach(
      query(
        collection(db, 'purchaseOrders'),
        where('orgId', '==', ORG_ID),
        where('vendorId', '==', params.vendorScopeId),
        where('approvalStatus', '==', 'APPROVED'),
        limit(100)
      )
    );
    attach(
      query(
        collection(db, 'poTracking'),
        where('orgId', '==', ORG_ID),
        where('vendorId', '==', params.vendorScopeId),
        limit(200)
      )
    );
    attach(
      query(
        collection(db, 'invoices'),
        where('orgId', '==', ORG_ID),
        where('vendorId', '==', params.vendorScopeId),
        limit(100)
      )
    );
  } else {
    attach(query(collection(db, 'purchaseOrders'), where('orgId', '==', ORG_ID), limit(200)));
    attach(query(collection(db, 'poTracking'), where('orgId', '==', ORG_ID), limit(200)));
    attach(query(collection(db, 'grns'), where('orgId', '==', ORG_ID), limit(200)));
    attach(query(collection(db, 'inventory'), where('orgId', '==', ORG_ID), limit(200)));
    attach(query(collection(db, 'invoices'), where('orgId', '==', ORG_ID), limit(200)));
    attach(query(collection(db, 'notifications'), where('userId', '==', params.uid), limit(60)));
  }

  return () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    unsubs.forEach((fn) => fn());
  };
}



