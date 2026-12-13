import React, { useState } from 'react';
import { CheckCircle2, Eye, XCircle, RotateCcw } from 'lucide-react';
import { PurchaseOrder, RoleCode } from '../../types/erp';
import { ErpDataSnapshot, runPoApprovalAction } from '../../lib/erpService';
import { canRoleApproveLevel, getApprovalStageLabel } from '../../lib/procurementEngine';
import { formatDateIN, formatINR } from '../../lib/format';
import { StatusTag } from '../StatusIndicator';

interface ApprovalsModuleProps {
  data: ErpDataSnapshot;
  activeRole: RoleCode;
  onOpenPo: (poId: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

export const ApprovalsModule: React.FC<ApprovalsModuleProps> = ({
  data,
  activeRole,
  onOpenPo,
  onRefresh,
  onToast,
}) => {
  const [commentsMap, setCommentsMap] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const pendingQueue = data.purchaseOrders.filter((po) =>
    ['PENDING_L1', 'PENDING_L2', 'PENDING_FINAL'].includes(po.approvalStatus)
  );

  const execute = async (po: PurchaseOrder, action: 'APPROVE' | 'REJECT' | 'REQUEST_MODIFICATION') => {
    const comment = (commentsMap[po.id] || '').trim();
    if (action !== 'APPROVE' && !comment) {
      onToast('Please enter approval comments before rejecting or requesting modification.', 'error');
      return;
    }
    setBusyId(po.id);
    try {
      await runPoApprovalAction(po, action, comment, activeRole);
      setCommentsMap((prev) => ({ ...prev, [po.id]: '' }));
      await onRefresh();
      onToast(`${po.poNumber}: ${action.replaceAll('_', ' ')} completed.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Approval action failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Purchase Order Approval Workflow</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Multi-level procurement sign-off: Purchase Executive → Level 1 (Purchase Manager) → Level 2 (Senior Manager) → Level 3 (Final Approval)
        </p>
      </div>

      {/* Pipeline Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[
          { label: 'Level 1 · Purchase Manager', count: pendingQueue.filter((p) => p.approvalStatus === 'PENDING_L1').length },
          { label: 'Level 2 · Senior Manager', count: pendingQueue.filter((p) => p.approvalStatus === 'PENDING_L2').length },
          { label: 'Level 3 · Final Approval', count: pendingQueue.filter((p) => p.approvalStatus === 'PENDING_FINAL').length },
        ].map((stage) => (
          <div key={stage.label} className="bg-white border border-slate-200 rounded-lg p-4">
            <p className="text-xs font-medium text-slate-500">{stage.label}</p>
            <p className="text-2xl font-semibold text-slate-900 mt-1.5 tabular-nums">{stage.count}</p>
          </div>
        ))}
      </div>

      {/* Pending PO Cards */}
      <div className="space-y-3">
        {pendingQueue.map((po) => {
          const eligible = canRoleApproveLevel(activeRole, po.currentApprovalLevel);
          return (
            <div key={po.id} className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => onOpenPo(po.id)}
                      className="text-sm font-semibold font-mono text-blue-600 hover:underline"
                    >
                      {po.poNumber}
                    </button>
                    <StatusTag status={po.approvalStatus} />
                    <span className="text-xs text-slate-500">
                      {getApprovalStageLabel(po.currentApprovalLevel)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 mt-1">
                    <strong>{po.vendorName}</strong> ({po.vendorCode}) → Plant{' '}
                    <span className="font-mono">{po.plantCode}</span> · Delivery: {formatDateIN(po.expectedDeliveryDate)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {po.items.length} SKU(s) · {po.totalQty} units · {po.categorySummary} · Created by {po.createdByName}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-base font-bold text-slate-900 tabular-nums">{formatINR(po.totalPoValue)}</p>
                  <p className="text-[11px] text-slate-500">
                    {po.taxType === 'INTRA_STATE' ? 'CGST+SGST' : 'IGST'} incl.
                  </p>
                </div>
              </div>

              <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5 pt-2 border-t border-slate-100">
                <input
                  type="text"
                  value={commentsMap[po.id] || ''}
                  onChange={(e) => setCommentsMap((prev) => ({ ...prev, [po.id]: e.target.value }))}
                  placeholder={
                    eligible
                      ? 'Add approval / review comments (required for Reject or Modification)...'
                      : `Requires ${po.currentApprovalLevel === 3 ? 'Super Admin' : 'Purchase Manager / Super Admin'} role`
                  }
                  disabled={!eligible}
                  className="flex-1 px-3 py-1.5 text-xs border border-slate-200 rounded-md disabled:bg-slate-50"
                />
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenPo(po.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
                  >
                    <Eye className="w-3.5 h-3.5" /> Inspect PO
                  </button>
                  {eligible && (
                    <>
                      <button
                        type="button"
                        disabled={busyId === po.id}
                        onClick={() => execute(po, 'APPROVE')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-md whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                      </button>
                      <button
                        type="button"
                        disabled={busyId === po.id}
                        onClick={() => execute(po, 'REQUEST_MODIFICATION')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-md whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Modify
                      </button>
                      <button
                        type="button"
                        disabled={busyId === po.id}
                        onClick={() => execute(po, 'REJECT')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-md whitespace-nowrap"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Reject
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {pendingQueue.length === 0 && (
          <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-sm text-slate-500">
            No purchase orders are currently awaiting approval.
          </div>
        )}
      </div>
    </div>
  );
};
