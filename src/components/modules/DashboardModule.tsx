import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import {
  FileText,
  Clock,
  CheckCircle2,
  Truck,
  PackageCheck,
  AlertTriangle,
  IndianRupee,
  FileEdit,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import { ErpDataSnapshot } from '../../lib/erpService';
import { formatDateIN, formatINR, formatINRCompact, getMonthLabel } from '../../lib/format';
import { StockAlertItem, SuggestedPoDraft } from '../../lib/procurementEngine';
import { StatusTag } from '../StatusIndicator';

interface DashboardModuleProps {
  data: ErpDataSnapshot;
  stockAlerts: StockAlertItem[];
  suggestedDrafts: SuggestedPoDraft[];
  canCreatePo: boolean;
  onOpenPo: (poId: string) => void;
  onNavigate: (mod: 'purchase-orders' | 'approvals' | 'po-tracking' | 'inventory') => void;
  onQuickCreateSuggestedDraft: (draft: SuggestedPoDraft) => void;
}

const CHART_COLORS = ['#2563EB', '#0EA5E9', '#10B981', '#F59E0B', '#EF4444', '#6366F1', '#64748B'];

export const DashboardModule: React.FC<DashboardModuleProps> = ({
  data,
  stockAlerts,
  suggestedDrafts,
  canCreatePo,
  onOpenPo,
  onNavigate,
  onQuickCreateSuggestedDraft,
}) => {
  const todayIso = new Date().toISOString().slice(0, 10);

  const metrics = useMemo(() => {
    const pos = data.purchaseOrders;
    const totalPos = pos.length;
    const draftPos = pos.filter((p) => p.approvalStatus === 'DRAFT' || p.approvalStatus === 'MODIFICATION_REQUESTED').length;
    const pendingApproval = pos.filter((p) =>
      ['PENDING_L1', 'PENDING_L2', 'PENDING_FINAL'].includes(p.approvalStatus)
    ).length;
    const approvedPos = pos.filter((p) => p.approvalStatus === 'APPROVED').length;
    const dispatched = pos.filter((p) => Boolean(p.sentToVendorAt)).length;
    const goodsReceived = pos.filter(
      (p) => p.deliveryStatus === 'PARTIALLY_DELIVERED' || p.deliveryStatus === 'FULLY_DELIVERED'
    ).length;
    const overdue = pos.filter(
      (p) =>
        p.approvalStatus === 'APPROVED' &&
        p.deliveryStatus !== 'FULLY_DELIVERED' &&
        (p.deliveryStatus === 'OVERDUE' || p.expectedDeliveryDate < todayIso)
    ).length;
    const totalValue = pos
      .filter((p) => p.approvalStatus !== 'CANCELLED' && p.approvalStatus !== 'REJECTED')
      .reduce((sum, p) => sum + p.totalPoValue, 0);

    return {
      totalPos,
      draftPos,
      pendingApproval,
      approvedPos,
      dispatched,
      goodsReceived,
      overdue,
      totalValue,
    };
  }, [data.purchaseOrders, todayIso]);

  // 1. Monthly PO Value
  const monthlyPoChart = useMemo(() => {
    const map = new Map<string, number>();
    data.purchaseOrders
      .filter((p) => p.approvalStatus !== 'CANCELLED' && p.approvalStatus !== 'REJECTED')
      .forEach((p) => {
        const key = p.poDate.slice(0, 7);
        map.set(key, (map.get(key) || 0) + p.totalPoValue);
      });
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([ym, value]) => ({ month: getMonthLabel(`${ym}-01`), value: Math.round(value) }));
  }, [data.purchaseOrders]);

  // 2. POs by Status
  const statusPieData = useMemo(() => {
    const counts = new Map<string, number>();
    data.purchaseOrders.forEach((p) => {
      const label = p.approvalStatus.replaceAll('_', ' ');
      counts.set(label, (counts.get(label) || 0) + 1);
    });
    return Array.from(counts.entries()).map(([name, value]) => ({ name, value }));
  }, [data.purchaseOrders]);

  // 3. Vendor-wise Purchasing (Top 6)
  const vendorChart = useMemo(() => {
    const map = new Map<string, number>();
    data.purchaseOrders
      .filter((p) => p.approvalStatus !== 'CANCELLED' && p.approvalStatus !== 'REJECTED')
      .forEach((p) => {
        const shortName = p.vendorName.replace(/\s*\(Demo\)/i, '').slice(0, 22);
        map.set(shortName, (map.get(shortName) || 0) + p.totalPoValue);
      });
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([vendor, value]) => ({ vendor, value: Math.round(value) }));
  }, [data.purchaseOrders]);

  // 4. Category-wise Procurement
  const categoryChart = useMemo(() => {
    const map = new Map<string, number>();
    data.purchaseOrders
      .filter((p) => p.approvalStatus !== 'CANCELLED' && p.approvalStatus !== 'REJECTED')
      .forEach((p) => {
        p.items.forEach((it) => {
          map.set(it.categoryName, (map.get(it.categoryName) || 0) + it.lineTotal);
        });
      });
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([category, value]) => ({ category: category.slice(0, 18), value: Math.round(value) }));
  }, [data.purchaseOrders]);

  // 5. Monthly Goods Received (GRN Accepted Qty)
  const monthlyGrnChart = useMemo(() => {
    const map = new Map<string, { accepted: number; grns: number }>();
    data.grns.forEach((g) => {
      const key = g.receiptDate.slice(0, 7);
      const prev = map.get(key) || { accepted: 0, grns: 0 };
      prev.accepted += g.totalAcceptedQty;
      prev.grns += 1;
      map.set(key, prev);
    });
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([ym, stats]) => ({
        month: getMonthLabel(`${ym}-01`),
        acceptedQty: stats.accepted,
        receipts: stats.grns,
      }));
  }, [data.grns]);

  // 6. Pending vs Completed Orders
  const pendingVsCompleted = useMemo(() => {
    const completed = data.purchaseOrders.filter((p) => p.deliveryStatus === 'FULLY_DELIVERED').length;
    const partial = data.purchaseOrders.filter((p) => p.deliveryStatus === 'PARTIALLY_DELIVERED').length;
    const pendingDelivery = data.purchaseOrders.filter(
      (p) =>
        p.approvalStatus === 'APPROVED' &&
        !['FULLY_DELIVERED', 'PARTIALLY_DELIVERED'].includes(p.deliveryStatus)
    ).length;
    const pendingApproval = data.purchaseOrders.filter((p) =>
      ['DRAFT', 'PENDING_L1', 'PENDING_L2', 'PENDING_FINAL', 'MODIFICATION_REQUESTED'].includes(p.approvalStatus)
    ).length;
    return [
      { stage: 'Pending Approval', count: pendingApproval },
      { stage: 'Awaiting Delivery', count: pendingDelivery },
      { stage: 'Partial Receipt', count: partial },
      { stage: 'Completed', count: completed },
    ];
  }, [data.purchaseOrders]);

  // Operational Tables
  const recentPos = data.purchaseOrders.slice(0, 6);
  const pendingApprovalPos = data.purchaseOrders
    .filter((p) => ['PENDING_L1', 'PENDING_L2', 'PENDING_FINAL'].includes(p.approvalStatus))
    .slice(0, 6);
  const upcomingDeliveries = data.purchaseOrders
    .filter(
      (p) =>
        p.approvalStatus === 'APPROVED' &&
        p.deliveryStatus !== 'FULLY_DELIVERED' &&
        p.expectedDeliveryDate >= todayIso
    )
    .sort((a, b) => a.expectedDeliveryDate.localeCompare(b.expectedDeliveryDate))
    .slice(0, 6);
  const overduePos = data.purchaseOrders
    .filter(
      (p) =>
        p.approvalStatus === 'APPROVED' &&
        p.deliveryStatus !== 'FULLY_DELIVERED' &&
        (p.deliveryStatus === 'OVERDUE' || p.expectedDeliveryDate < todayIso)
    )
    .slice(0, 6);

  const vendorActivities = useMemo(() => {
    const events: Array<{ date: string; vendor: string; ref: string; type: string; status: string; amount?: number }> = [];
    data.grns.slice(0, 4).forEach((g) => {
      events.push({
        date: g.receiptDate,
        vendor: g.vendorName,
        ref: g.grnNumber,
        type: `Goods Receipt (${g.totalAcceptedQty} units)`,
        status: g.status,
      });
    });
    data.invoices.slice(0, 4).forEach((inv) => {
      events.push({
        date: inv.invoiceDate,
        vendor: inv.vendorName,
        ref: inv.vendorInvoiceNo,
        type: 'Vendor Invoice',
        status: inv.matchStatus,
        amount: inv.totalAmount,
      });
    });
    return events.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
  }, [data.grns, data.invoices]);

  const kpis = [
    { label: 'Total Purchase Orders', value: String(metrics.totalPos), icon: FileText, tone: 'text-blue-600 bg-blue-50' },
    { label: 'Draft Purchase Orders', value: String(metrics.draftPos), icon: FileEdit, tone: 'text-slate-600 bg-slate-100' },
    { label: 'Pending Approval', value: String(metrics.pendingApproval), icon: Clock, tone: 'text-amber-600 bg-amber-50' },
    { label: 'Approved Orders', value: String(metrics.approvedPos), icon: CheckCircle2, tone: 'text-emerald-600 bg-emerald-50' },
    { label: 'Orders Dispatched', value: String(metrics.dispatched), icon: Truck, tone: 'text-indigo-600 bg-indigo-50' },
    { label: 'Goods Received', value: String(metrics.goodsReceived), icon: PackageCheck, tone: 'text-emerald-600 bg-emerald-50' },
    { label: 'Overdue Deliveries', value: String(metrics.overdue), icon: AlertTriangle, tone: 'text-red-600 bg-red-50' },
    { label: 'Total Procurement Value', value: formatINRCompact(metrics.totalValue), sub: formatINR(metrics.totalValue), icon: IndianRupee, tone: 'text-blue-700 bg-blue-50' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Procurement Executive Dashboard</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Live supply-chain metrics aggregated from Firestore purchase orders, GRNs, inventory & vendor records
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('po-tracking')}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-md whitespace-nowrap shrink-0"
          >
            PO Tracking Register
          </button>
          <button
            type="button"
            onClick={() => onNavigate('purchase-orders')}
            className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md whitespace-nowrap shrink-0"
          >
            Manage Purchase Orders
          </button>
        </div>
      </div>

      {/* 8 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-slate-500">{kpi.label}</p>
                <div className={`w-8 h-8 rounded-md flex items-center justify-center shrink-0 ${kpi.tone}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <p className="mt-2.5 text-2xl font-semibold text-slate-900 tabular-nums">{kpi.value}</p>
              {kpi.sub && <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">{kpi.sub}</p>}
            </div>
          );
        })}
      </div>

      {/* Automated Stock Monitor & Suggested PO Drafts Strip */}
      {stockAlerts.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-md bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Automated Stock Monitor · {stockAlerts.length} Item(s) Below Reorder Level
                </h2>
                <p className="text-xs text-slate-500">
                  {suggestedDrafts.length} replenishment PO draft(s) suggested based on MOQ, preferred vendor, and open in-transit stock
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0"
            >
              Open Stock Monitor <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {suggestedDrafts.length > 0 && (
            <div className="mt-3 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {suggestedDrafts.slice(0, 3).map((draft) => (
                <div
                  key={draft.suggestionKey}
                  className="p-3 rounded-md bg-slate-50 border border-slate-200 flex flex-col justify-between gap-2.5"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 truncate">
                        {draft.vendorName}
                      </span>
                      <StatusTag status={draft.highestSeverity} />
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Plant: <span className="font-mono text-slate-700">{draft.plantCode}</span> ·{' '}
                      <span className="tabular-nums">{draft.items.length} SKU(s)</span> ·{' '}
                      <span className="tabular-nums">{draft.totalSuggestedQty} units</span>
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/80">
                    <span className="text-xs font-semibold text-slate-800 tabular-nums">
                      Est. {formatINR(draft.estimatedPoValue)}
                    </span>
                    {canCreatePo && (
                      <button
                        type="button"
                        onClick={() => onQuickCreateSuggestedDraft(draft)}
                        className="px-2.5 py-1 text-[11px] font-medium text-white bg-blue-600 hover:bg-blue-700 rounded whitespace-nowrap shrink-0"
                      >
                        Generate Draft PO
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 6 Analytical Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Chart 1: Monthly PO Value */}
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Monthly Purchase Order Value (₹)</h3>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyPoChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} tickFormatter={(v) => formatINRCompact(v)} />
                <Tooltip formatter={(val: unknown) => formatINR(Number(val))} />
                <Bar dataKey="value" name="PO Value" fill="#2563EB" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 2: POs by Status */}
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Purchase Orders by Approval Status</h3>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={statusPieData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={48} outerRadius={80} paddingAngle={2}>
                  {statusPieData.map((_, i) => (
                    <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 3: Vendor-wise Purchasing */}
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Top Vendors by Procurement Spend (₹)</h3>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={vendorChart} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#64748B' }} tickFormatter={(v) => formatINRCompact(v)} />
                <YAxis dataKey="vendor" type="category" width={130} tick={{ fontSize: 11, fill: '#334155' }} />
                <Tooltip formatter={(val: unknown) => formatINR(Number(val))} />
                <Bar dataKey="value" name="Total PO Value" fill="#0F172A" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 4: Category-wise Procurement */}
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Category-wise Procurement Value (₹)</h3>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categoryChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="category" tick={{ fontSize: 10, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} tickFormatter={(v) => formatINRCompact(v)} />
                <Tooltip formatter={(val: unknown) => formatINR(Number(val))} />
                <Bar dataKey="value" name="Category Value" fill="#0EA5E9" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 5: Monthly Goods Received */}
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Monthly Goods Received (Accepted Units)</h3>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyGrnChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip />
                <Bar dataKey="acceptedQty" name="Accepted Qty" fill="#10B981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 6: Pending vs Completed Orders */}
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Pending vs Completed Order Pipeline</h3>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={pendingVsCompleted}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="stage" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip />
                <Bar dataKey="count" name="Orders" radius={[4, 4, 0, 0]}>
                  {pendingVsCompleted.map((_, idx) => (
                    <Cell key={idx} fill={['#F59E0B', '#2563EB', '#0EA5E9', '#10B981'][idx]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* 5 Live Operational Tables */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Table 1: Recent Purchase Orders */}
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Recent Purchase Orders</h3>
            <button
              type="button"
              onClick={() => onNavigate('purchase-orders')}
              className="text-xs font-medium text-blue-600 hover:text-blue-700"
            >
              View All
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">PO Number</th>
                  <th className="px-3 py-2 text-left font-medium">Vendor</th>
                  <th className="px-3 py-2 text-right font-medium">Value</th>
                  <th className="px-3 py-2 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentPos.map((po) => (
                  <tr key={po.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-mono">
                      <button
                        type="button"
                        onClick={() => onOpenPo(po.id)}
                        className="text-blue-600 hover:underline font-medium"
                      >
                        {po.poNumber}
                      </button>
                    </td>
                    <td className="px-3 py-2 text-slate-700 truncate max-w-[180px]">{po.vendorName}</td>
                    <td className="px-3 py-2 text-right font-medium tabular-nums text-slate-900">
                      {formatINR(po.totalPoValue)}
                    </td>
                    <td className="px-3 py-2">
                      <StatusTag status={po.approvalStatus} />
                    </td>
                  </tr>
                ))}
                {recentPos.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-3 py-6 text-center text-slate-400">
                      No purchase orders found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Table 2: Pending Approvals */}
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Pending Multi-Level Approvals</h3>
            <button
              type="button"
              onClick={() => onNavigate('approvals')}
              className="text-xs font-medium text-blue-600 hover:text-blue-700"
            >
              Open Queue
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">PO Number</th>
                  <th className="px-3 py-2 text-left font-medium">Vendor</th>
                  <th className="px-3 py-2 text-right font-medium">Amount</th>
                  <th className="px-3 py-2 text-left font-medium">Stage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pendingApprovalPos.map((po) => (
                  <tr key={po.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-mono">
                      <button
                        type="button"
                        onClick={() => onOpenPo(po.id)}
                        className="text-blue-600 hover:underline font-medium"
                      >
                        {po.poNumber}
                      </button>
                    </td>
                    <td className="px-3 py-2 text-slate-700 truncate max-w-[180px]">{po.vendorName}</td>
                    <td className="px-3 py-2 text-right font-medium tabular-nums">{formatINR(po.totalPoValue)}</td>
                    <td className="px-3 py-2">
                      <StatusTag status={po.approvalStatus} />
                    </td>
                  </tr>
                ))}
                {pendingApprovalPos.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-3 py-6 text-center text-slate-400">
                      All approval queues are clear.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Table 3: Upcoming Deliveries */}
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Upcoming Deliveries</h3>
            <span className="text-[11px] text-slate-500">Scheduled Approved POs</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">PO #</th>
                  <th className="px-3 py-2 text-left font-medium">Plant</th>
                  <th className="px-3 py-2 text-left font-medium">Expected Date</th>
                  <th className="px-3 py-2 text-left font-medium">Delivery</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {upcomingDeliveries.map((po) => (
                  <tr key={po.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-mono">
                      <button type="button" onClick={() => onOpenPo(po.id)} className="text-blue-600 hover:underline font-medium">
                        {po.poNumber}
                      </button>
                    </td>
                    <td className="px-3 py-2 font-mono text-slate-700">{po.plantCode}</td>
                    <td className="px-3 py-2 tabular-nums text-slate-700">{formatDateIN(po.expectedDeliveryDate)}</td>
                    <td className="px-3 py-2"><StatusTag status={po.deliveryStatus} /></td>
                  </tr>
                ))}
                {upcomingDeliveries.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-3 py-6 text-center text-slate-400">
                      No upcoming deliveries scheduled.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Table 4: Overdue Purchase Orders */}
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Overdue Purchase Orders</h3>
            <span className="text-[11px] text-red-600 font-medium">Action Required</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">PO #</th>
                  <th className="px-3 py-2 text-left font-medium">Vendor</th>
                  <th className="px-3 py-2 text-left font-medium">Due Date</th>
                  <th className="px-3 py-2 text-right font-medium">Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {overduePos.map((po) => (
                  <tr key={po.id} className="hover:bg-red-50/40">
                    <td className="px-3 py-2 font-mono">
                      <button type="button" onClick={() => onOpenPo(po.id)} className="text-red-700 hover:underline font-medium">
                        {po.poNumber}
                      </button>
                    </td>
                    <td className="px-3 py-2 text-slate-700 truncate max-w-[170px]">{po.vendorName}</td>
                    <td className="px-3 py-2 tabular-nums text-red-700 font-medium">{formatDateIN(po.expectedDeliveryDate)}</td>
                    <td className="px-3 py-2 text-right tabular-nums font-medium">{formatINR(po.totalPoValue)}</td>
                  </tr>
                ))}
                {overduePos.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-3 py-6 text-center text-slate-400">
                      No overdue deliveries.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Table 5: Recent Vendor Activities */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">Recent Vendor Activities (GRNs & Invoices)</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2 text-left font-medium">Date</th>
                <th className="px-4 py-2 text-left font-medium">Vendor</th>
                <th className="px-4 py-2 text-left font-medium">Reference</th>
                <th className="px-4 py-2 text-left font-medium">Activity</th>
                <th className="px-4 py-2 text-right font-medium">Amount</th>
                <th className="px-4 py-2 text-left font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {vendorActivities.map((act, idx) => (
                <tr key={`${act.ref}-${idx}`} className="hover:bg-slate-50">
                  <td className="px-4 py-2 tabular-nums text-slate-600">{formatDateIN(act.date)}</td>
                  <td className="px-4 py-2 font-medium text-slate-800">{act.vendor}</td>
                  <td className="px-4 py-2 font-mono text-slate-700">{act.ref}</td>
                  <td className="px-4 py-2 text-slate-600">{act.type}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-slate-800">
                    {act.amount ? formatINR(act.amount) : '—'}
                  </td>
                  <td className="px-4 py-2">
                    <StatusTag status={act.status} />
                  </td>
                </tr>
              ))}
              {vendorActivities.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                    No recent vendor GRN or invoice activities recorded.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
