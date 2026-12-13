import React from 'react';

type Tone = 'green' | 'amber' | 'red' | 'blue' | 'slate' | 'indigo';

const TONE_MAP: Record<Tone, string> = {
  green: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  amber: 'bg-amber-50 text-amber-800 border-amber-200',
  red: 'bg-red-50 text-red-700 border-red-200',
  blue: 'bg-blue-50 text-blue-700 border-blue-200',
  indigo: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  slate: 'bg-slate-100 text-slate-700 border-slate-200',
};

export function resolveStatusMeta(status: string): { label: string; tone: Tone } {
  const s = (status || '').toUpperCase().replace(/\s+/g, '_');
  switch (s) {
    case 'APPROVED':
    case 'FULLY_DELIVERED':
    case 'COMPLETED':
    case 'MATCHED':
    case 'PAID':
    case 'ACTIVE':
    case 'CONVERTED_TO_PO':
    case 'MANAGER_APPROVED':
      return { label: formatLabel(status), tone: 'green' };
    case 'PENDING_L1':
      return { label: 'Pending L1', tone: 'amber' };
    case 'PENDING_L2':
      return { label: 'Pending L2', tone: 'amber' };
    case 'PENDING_FINAL':
      return { label: 'Pending Final', tone: 'amber' };
    case 'PENDING':
    case 'PENDING_MANAGER':
    case 'UNDER_VERIFICATION':
    case 'PURCHASE_REVIEW':
    case 'PARTIALLY_DELIVERED':
    case 'PARTIALLY_PAID':
    case 'MODIFICATION_REQUESTED':
    case 'DELAYED':
    case 'MEDIUM':
    case 'HIGH':
    case 'LOW':
      return { label: formatLabel(status), tone: s === 'LOW' ? 'slate' : 'amber' };
    case 'REJECTED':
    case 'CANCELLED':
    case 'OVERDUE':
    case 'ON_HOLD':
    case 'BLACKLISTED':
    case 'CRITICAL':
    case 'URGENT':
    case 'EXCESS_BILLING':
    case 'QTY_MISMATCH':
    case 'PRICE_MISMATCH':
    case 'TAX_MISMATCH':
      return { label: formatLabel(status), tone: 'red' };
    case 'SCHEDULED':
      return { label: 'Scheduled', tone: 'blue' };
    case 'DRAFT':
    case 'NOT_YET_DISPATCHED':
    case 'INACTIVE':
    default:
      return { label: formatLabel(status), tone: 'slate' };
  }
}

function formatLabel(raw: string): string {
  if (!raw) return '—';
  if (raw.includes(' ')) return raw;
  return raw
    .toLowerCase()
    .split('_')
    .map((w) => (w === 'po' ? 'PO' : w === 'grn' ? 'GRN' : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}

export const StatusTag: React.FC<{ status: string; labelOverride?: string }> = ({
  status,
  labelOverride,
}) => {
  const { label, tone } = resolveStatusMeta(status);
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium border rounded whitespace-nowrap shrink-0 ${TONE_MAP[tone]}`}
    >
      {labelOverride || label}
    </span>
  );
};
