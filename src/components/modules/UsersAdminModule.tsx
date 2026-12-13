import React, { useState } from 'react';
import { Plus, Shield, Edit3, X } from 'lucide-react';
import { ErpUser, ROLE_LABELS, RoleCode } from '../../types/erp';
import { ErpDataSnapshot, saveErpStaffUser } from '../../lib/erpService';
import { formatTimestampIN } from '../../lib/format';
import { StatusTag } from '../StatusIndicator';

interface UsersAdminModuleProps {
  data: ErpDataSnapshot;
  activeRole: RoleCode;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

export const UsersAdminModule: React.FC<UsersAdminModuleProps> = ({
  data,
  activeRole,
  onRefresh,
  onToast,
}) => {
  const [tab, setTab] = useState<'users' | 'audit'>('users');
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<ErpUser | null>(null);
  const [form, setForm] = useState({
    employeeCode: '',
    fullName: '',
    email: '',
    mobile: '',
    role: 'PURCHASE_EXEC' as RoleCode,
    assignedPlant: 'HQ-MUM',
    vendorId: '',
    isActive: true,
  });
  const [busy, setBusy] = useState(false);

  const vendorById = new Map(data.vendors.map((v) => [v.id, v]));

  const openAdd = () => {
    setEditing(null);
    setForm({
      employeeCode: `EMP-${String(data.erpUsers.length + 1).padStart(3, '0')}`,
      fullName: '',
      email: '',
      mobile: '',
      role: 'PURCHASE_EXEC',
      assignedPlant: 'HQ-MUM',
      vendorId: data.vendors[0]?.id || '',
      isActive: true,
    });
    setShowModal(true);
  };

  const openEdit = (u: ErpUser) => {
    setEditing(u);
    setForm({
      employeeCode: u.employeeCode,
      fullName: u.fullName,
      email: u.email,
      mobile: u.mobile || '',
      role: u.role,
      assignedPlant: u.assignedPlant || 'HQ-MUM',
      vendorId: u.vendorId || data.vendors[0]?.id || '',
      isActive: u.isActive,
    });
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.role === 'VENDOR' && !form.vendorId) {
      onToast('Select a linked Vendor Master company for a Vendor Portal account.', 'error');
      return;
    }
    setBusy(true);
    try {
      await saveErpStaffUser(
        {
          ...form,
          vendorId: form.role === 'VENDOR' ? form.vendorId : '',
          assignedPlant: form.role === 'VENDOR' ? 'PORTAL' : form.assignedPlant,
          isDemo: editing?.isDemo ?? false,
        },
        editing?.id,
        activeRole
      );
      setShowModal(false);
      await onRefresh();
      onToast(`Account record for ${form.fullName} saved.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save user.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Users, Roles & System Audit Logs</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Super Admin access governance · Role-based permissions & immutable procurement activity trail
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md border ${
              tab === 'users' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
            }`}
          >
            Staff Directory ({data.erpUsers.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md border ${
              tab === 'audit' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
            }`}
          >
            Audit Logs ({data.auditLogs.length})
          </button>
          {tab === 'users' && (
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" /> Add Staff User
            </button>
          )}
        </div>
      </div>

      {tab === 'users' ? (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs whitespace-nowrap">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2.5 text-left font-medium">Emp Code</th>
                  <th className="px-3 py-2.5 text-left font-medium">Full Name</th>
                  <th className="px-3 py-2.5 text-left font-medium">Email / Mobile</th>
                  <th className="px-3 py-2.5 text-left font-medium">Role</th>
                  <th className="px-3 py-2.5 text-left font-medium">Assigned Plant</th>
                  <th className="px-3 py-2.5 text-left font-medium">Status</th>
                  <th className="px-3 py-2.5 text-right font-medium">Edit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.erpUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-mono font-semibold text-slate-900">{u.employeeCode}</td>
                    <td className="px-3 py-2.5 font-medium text-slate-900">{u.fullName}</td>
                    <td className="px-3 py-2.5 text-slate-600">
                      <div>{u.email}</div>
                      <div className="text-[11px] text-slate-400">{u.mobile || '—'}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="inline-flex items-center gap-1 text-slate-800 font-medium">
                        <Shield className="w-3.5 h-3.5 text-blue-600" />
                        {ROLE_LABELS[u.role]}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-slate-600">
                      {u.role === 'VENDOR' && u.vendorId ? (
                        <span className="font-sans text-slate-700">
                          {vendorById.get(u.vendorId)?.companyName || u.vendorId}
                        </span>
                      ) : (
                        u.assignedPlant || 'HQ-MUM'
                      )}
                    </td>
                    <td className="px-3 py-2.5"><StatusTag status={u.isActive ? 'ACTIVE' : 'INACTIVE'} /></td>
                    <td className="px-3 py-2.5 text-right">
                      <button type="button" onClick={() => openEdit(u)} className="p-1 text-slate-500 hover:text-blue-600">
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs whitespace-nowrap">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2.5 text-left font-medium">Timestamp</th>
                  <th className="px-3 py-2.5 text-left font-medium">User / Role</th>
                  <th className="px-3 py-2.5 text-left font-medium">Action</th>
                  <th className="px-3 py-2.5 text-left font-medium">Entity</th>
                  <th className="px-3 py-2.5 text-left font-medium">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 tabular-nums text-slate-500">{formatTimestampIN(log.createdAt)}</td>
                    <td className="px-3 py-2">
                      <div className="font-medium text-slate-900">{log.userName}</div>
                      <div className="text-[10px] text-slate-400">{log.userRole}</div>
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-blue-700">{log.action}</td>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-600">{log.entityType}</td>
                    <td className="px-3 py-2 text-slate-700">{log.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleSave} className="bg-white rounded-lg max-w-md w-full p-5 space-y-3.5 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <h3 className="text-sm font-semibold text-slate-900">{editing ? 'Edit Staff User' : 'Add Staff User'}</h3>
              <button type="button" onClick={() => setShowModal(false)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Employee Code *</label>
                <input required type="text" value={form.employeeCode} onChange={(e) => setForm({ ...form, employeeCode: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-200 rounded font-mono" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Assigned Plant</label>
                <input type="text" value={form.assignedPlant} onChange={(e) => setForm({ ...form, assignedPlant: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-200 rounded font-mono" />
              </div>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Full Name *</label>
              <input required type="text" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-200 rounded" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Corporate Email *</label>
              <input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-200 rounded" />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Mobile</label>
                <input type="text" value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-200 rounded" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">ERP Role *</label>
                <select
                  value={form.role}
                  onChange={(e) => {
                    const nextRole = e.target.value as RoleCode;
                    setForm({
                      ...form,
                      role: nextRole,
                      vendorId:
                        nextRole === 'VENDOR'
                          ? form.vendorId || data.vendors[0]?.id || ''
                          : form.vendorId,
                    });
                  }}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white"
                >
                  {(Object.keys(ROLE_LABELS) as RoleCode[]).map((r) => (
                    <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                  ))}
                </select>
              </div>
            </div>
            {form.role === 'VENDOR' && (
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Linked Supplier Company (Vendor Portal Scope) *
                </label>
                <select
                  required
                  value={form.vendorId}
                  onChange={(e) => setForm({ ...form, vendorId: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white"
                >
                  <option value="">Select Supplier from Vendor Master...</option>
                  {data.vendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.companyName} ({v.vendorCode})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <label className="flex items-center gap-2 text-slate-700">
              <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
              Active Account
            </label>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setShowModal(false)} className="px-3 py-1.5 bg-slate-100 rounded-md">Cancel</button>
              <button type="submit" disabled={busy} className="px-3.5 py-1.5 font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md">Save User</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
