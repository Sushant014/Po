import React, { useMemo, useState } from 'react';
import { Plus, Search, Edit3, Eye, X, Building2 } from 'lucide-react';
import { RoleCode, Vendor } from '../../types/erp';
import { createOrUpdateVendor, ErpDataSnapshot } from '../../lib/erpService';
import { validateGSTIN } from '../../lib/procurementEngine';
import { formatDateIN, formatINR } from '../../lib/format';
import { StatusTag } from '../StatusIndicator';

interface VendorsModuleProps {
  data: ErpDataSnapshot;
  activeRole: RoleCode;
  onOpenPo: (poId: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

const BLANK_VENDOR = {
  vendorCode: '',
  companyName: '',
  contactPerson: '',
  mobile: '',
  email: '',
  gstin: '',
  pan: '',
  address: '',
  city: '',
  state: 'Maharashtra',
  stateCode: '27',
  pinCode: '',
  bankAccountName: '',
  bankAccountNo: '',
  bankIfsc: '',
  bankName: '',
  paymentTerms: 'Net 30 Days',
  vendorCategory: 'Grocery & Staples',
  status: 'ACTIVE' as Vendor['status'],
};

export const VendorsModule: React.FC<VendorsModuleProps> = ({
  data,
  activeRole,
  onOpenPo,
  onRefresh,
  onToast,
}) => {
  const canEdit = ['SUPER_ADMIN', 'PURCHASE_MANAGER', 'PURCHASE_EXEC'].includes(activeRole);
  const canChangeStatus = ['SUPER_ADMIN', 'PURCHASE_MANAGER'].includes(activeRole);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [showModal, setShowModal] = useState(false);
  const [editingVendor, setEditingVendor] = useState<Vendor | null>(null);
  const [profileVendor, setProfileVendor] = useState<Vendor | null>(null);
  const [form, setForm] = useState(BLANK_VENDOR);
  const [busy, setBusy] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.vendors.filter((v) => {
      if (statusFilter !== 'ALL' && v.status !== statusFilter) return false;
      if (q && !`${v.vendorCode} ${v.companyName} ${v.gstin} ${v.city} ${v.vendorCategory}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [data.vendors, search, statusFilter]);

  const openAdd = () => {
    setEditingVendor(null);
    setForm({
      ...BLANK_VENDOR,
      vendorCode: `VND-${1001 + data.vendors.length}`,
    });
    setShowModal(true);
  };

  const openEdit = (v: Vendor) => {
    setEditingVendor(v);
    setForm({
      vendorCode: v.vendorCode,
      companyName: v.companyName,
      contactPerson: v.contactPerson,
      mobile: v.mobile,
      email: v.email,
      gstin: v.gstin,
      pan: v.pan,
      address: v.address,
      city: v.city,
      state: v.state,
      stateCode: v.stateCode,
      pinCode: v.pinCode,
      bankAccountName: v.bankAccountName || v.companyName,
      bankAccountNo: v.bankAccountNo || '',
      bankIfsc: v.bankIfsc || '',
      bankName: v.bankName || '',
      paymentTerms: v.paymentTerms,
      vendorCategory: v.vendorCategory,
      status: v.status,
    });
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const gstCheck = validateGSTIN(form.gstin);
    if (!gstCheck.valid) {
      onToast('Enter a valid 15-character Indian GSTIN (e.g. 27AAACD1111A1Z2).', 'error');
      return;
    }
    if (form.pan.trim().length !== 10) {
      onToast('PAN must be 10 characters.', 'error');
      return;
    }
    setBusy(true);
    try {
      await createOrUpdateVendor(
        {
          ...form,
          gstin: form.gstin.trim().toUpperCase(),
          pan: form.pan.trim().toUpperCase(),
          stateCode: gstCheck.stateCode,
          productCategories: [form.vendorCategory],
          isDemo: editingVendor?.isDemo ?? false,
        },
        editingVendor?.id,
        activeRole
      );
      setShowModal(false);
      await onRefresh();
      onToast(`Vendor ${form.companyName} saved.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save vendor.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggleStatus = async (v: Vendor) => {
    setBusy(true);
    try {
      const nextStatus: Vendor['status'] = v.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
      const { id, orgId: _org, ...rest } = v;
      await createOrUpdateVendor({ ...rest, status: nextStatus }, id, activeRole);
      await onRefresh();
      onToast(`${v.companyName} set to ${nextStatus}.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to change status.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const profileStats = useMemo(() => {
    if (!profileVendor) return null;
    const pos = data.purchaseOrders.filter((p) => p.vendorId === profileVendor.id);
    const invs = data.invoices.filter((i) => i.vendorId === profileVendor.id);
    const totalSpend = pos
      .filter((p) => p.approvalStatus !== 'CANCELLED' && p.approvalStatus !== 'REJECTED')
      .reduce((s, p) => s + p.totalPoValue, 0);
    const outstanding = invs.reduce((s, i) => s + Math.max(0, i.totalAmount - i.paidAmount), 0);
    const overdueCount = pos.filter((p) => p.deliveryStatus === 'OVERDUE').length;
    return { pos, invs, totalSpend, outstanding, overdueCount };
  }, [profileVendor, data.purchaseOrders, data.invoices]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Vendor Master Database</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {data.vendors.length} registered suppliers · GSTIN, PAN, bank details & spend tracking
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" /> Add Vendor
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap gap-2.5 text-xs">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search vendor name, code, GSTIN, city..."
            className="w-full pl-8 pr-2.5 py-1.5 border border-slate-200 rounded-md"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-2.5 py-1.5 border border-slate-200 rounded-md bg-white"
        >
          <option value="ALL">All Statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Inactive</option>
          <option value="BLACKLISTED">Blacklisted</option>
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs whitespace-nowrap">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-3 py-2.5 text-left font-medium">Code</th>
                <th className="px-3 py-2.5 text-left font-medium">Company Name</th>
                <th className="px-3 py-2.5 text-left font-medium">Contact</th>
                <th className="px-3 py-2.5 text-left font-medium">GSTIN / PAN</th>
                <th className="px-3 py-2.5 text-left font-medium">Location</th>
                <th className="px-3 py-2.5 text-left font-medium">Category</th>
                <th className="px-3 py-2.5 text-left font-medium">Terms</th>
                <th className="px-3 py-2.5 text-left font-medium">Status</th>
                <th className="px-3 py-2.5 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((v) => (
                <tr key={v.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2.5 font-mono font-semibold text-slate-900">{v.vendorCode}</td>
                  <td className="px-3 py-2.5 font-medium text-slate-900">{v.companyName}</td>
                  <td className="px-3 py-2.5 text-slate-600">
                    <div>{v.contactPerson}</div>
                    <div className="text-[11px] text-slate-400">{v.mobile}</div>
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[11px]">
                    <div>{v.gstin}</div>
                    <div className="text-slate-400">PAN: {v.pan}</div>
                  </td>
                  <td className="px-3 py-2.5 text-slate-600">
                    {v.city}, {v.state} ({v.stateCode})
                  </td>
                  <td className="px-3 py-2.5 text-slate-700">{v.vendorCategory}</td>
                  <td className="px-3 py-2.5 text-slate-600">{v.paymentTerms}</td>
                  <td className="px-3 py-2.5"><StatusTag status={v.status} /></td>
                  <td className="px-3 py-2.5 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setProfileVendor(v)}
                        className="p-1 text-slate-500 hover:text-blue-600"
                        title="View Profile & Spend"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => openEdit(v)}
                          className="p-1 text-slate-500 hover:text-blue-600"
                          title="Edit Vendor"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {canChangeStatus && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => toggleStatus(v)}
                          className="px-2 py-0.5 text-[11px] border border-slate-200 rounded hover:bg-slate-100"
                        >
                          {v.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Vendor Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleSave} className="bg-white rounded-lg max-w-2xl w-full p-5 max-h-[88vh] overflow-y-auto space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <h3 className="text-sm font-semibold text-slate-900">
                {editingVendor ? `Edit Vendor · ${editingVendor.vendorCode}` : 'Register New Vendor'}
              </h3>
              <button type="button" onClick={() => setShowModal(false)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Vendor Code *</label>
                <input required type="text" value={form.vendorCode} onChange={(e) => setForm({ ...form, vendorCode: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-200 rounded font-mono" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Company Name *</label>
                <input required type="text" value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-200 rounded" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Contact Person *</label>
                <input required type="text" value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-200 rounded" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Mobile Number *</label>
                <input required type="text" value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-200 rounded" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Email *</label>
                <input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-200 rounded" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">GSTIN (15-char) *</label>
                <input required maxLength={15} type="text" value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} className="w-full px-2.5 py-1.5 border border-slate-200 rounded font-mono uppercase" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">PAN (10-char) *</label>
                <input required maxLength={10} type="text" value={form.pan} onChange={(e) => setForm({ ...form, pan: e.target.value.toUpperCase() })} className="w-full px-2.5 py-1.5 border border-slate-200 rounded font-mono uppercase" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Vendor Category *</label>
                <select value={form.vendorCategory} onChange={(e) => setForm({ ...form, vendorCategory: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white">
                  {data.categories.map((c) => (
                    <option key={c.id} value={c.name}>{c.name}</option>
                  ))}
                  {data.categories.length === 0 && <option value="Grocery & Staples">Grocery & Staples</option>}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Address *</label>
                <input required type="text" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-200 rounded" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">City *</label>
                <input required type="text" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-200 rounded" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">State & PIN *</label>
                <div className="flex gap-2">
                  <input required type="text" value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} placeholder="State" className="w-2/3 px-2.5 py-1.5 border border-slate-200 rounded" />
                  <input required type="text" value={form.pinCode} onChange={(e) => setForm({ ...form, pinCode: e.target.value })} placeholder="PIN" className="w-1/3 px-2.5 py-1.5 border border-slate-200 rounded" />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Payment Terms *</label>
                <input required type="text" value={form.paymentTerms} onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-200 rounded" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Bank Name</label>
                <input type="text" value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-200 rounded" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Bank Account No.</label>
                <input type="text" value={form.bankAccountNo} onChange={(e) => setForm({ ...form, bankAccountNo: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-200 rounded font-mono" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">IFSC Code</label>
                <input type="text" value={form.bankIfsc} onChange={(e) => setForm({ ...form, bankIfsc: e.target.value.toUpperCase() })} className="w-full px-2.5 py-1.5 border border-slate-200 rounded font-mono uppercase" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setShowModal(false)} className="px-3 py-1.5 bg-slate-100 rounded-md">
                Cancel
              </button>
              <button type="submit" disabled={busy} className="px-4 py-1.5 font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md">
                Save Vendor
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Vendor Profile Drawer / Modal */}
      {profileVendor && profileStats && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg max-w-2xl w-full p-6 max-h-[85vh] overflow-y-auto space-y-4 text-xs">
            <div className="flex items-start justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-md bg-blue-50 text-blue-700 flex items-center justify-center">
                  <Building2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900">{profileVendor.companyName}</h3>
                  <p className="font-mono text-[11px] text-slate-500">
                    {profileVendor.vendorCode} · GSTIN {profileVendor.gstin} · PAN {profileVendor.pan}
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setProfileVendor(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                <p className="text-slate-500">Total PO Spend</p>
                <p className="text-base font-bold text-slate-900 mt-0.5 tabular-nums">{formatINR(profileStats.totalSpend)}</p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                <p className="text-slate-500">Outstanding Payable</p>
                <p className="text-base font-bold text-amber-700 mt-0.5 tabular-nums">{formatINR(profileStats.outstanding)}</p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                <p className="text-slate-500">Orders / Overdue</p>
                <p className="text-base font-bold text-slate-900 mt-0.5 tabular-nums">
                  {profileStats.pos.length} / <span className={profileStats.overdueCount > 0 ? 'text-red-600' : 'text-emerald-700'}>{profileStats.overdueCount}</span>
                </p>
              </div>
            </div>

            <div>
              <h4 className="font-semibold text-slate-800 mb-2">Purchase Order History ({profileStats.pos.length})</h4>
              <div className="border border-slate-200 rounded overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-1.5 text-left">PO #</th>
                      <th className="px-3 py-1.5 text-left">Date</th>
                      <th className="px-3 py-1.5 text-right">Value</th>
                      <th className="px-3 py-1.5 text-left">Delivery</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {profileStats.pos.map((po) => (
                      <tr key={po.id}>
                        <td className="px-3 py-1.5 font-mono">
                          <button
                            type="button"
                            onClick={() => {
                              setProfileVendor(null);
                              onOpenPo(po.id);
                            }}
                            className="text-blue-600 hover:underline"
                          >
                            {po.poNumber}
                          </button>
                        </td>
                        <td className="px-3 py-1.5 tabular-nums">{formatDateIN(po.poDate)}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums font-medium">{formatINR(po.totalPoValue)}</td>
                        <td className="px-3 py-1.5"><StatusTag status={po.deliveryStatus} /></td>
                      </tr>
                    ))}
                    {profileStats.pos.length === 0 && (
                      <tr><td colSpan={4} className="px-3 py-4 text-center text-slate-400">No POs placed yet.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
