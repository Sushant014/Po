import React, { useMemo, useState } from 'react';
import { Download, FileText } from 'lucide-react';
import { ErpDataSnapshot } from '../../lib/erpService';
import { formatDateIN, formatINR, getMonthLabel } from '../../lib/format';
import { exportRowsToExcel, exportTableToPDF } from '../../lib/exports';

interface ReportsModuleProps {
  data: ErpDataSnapshot;
}

const REPORT_TYPES = [
  { id: 'daily', label: 'Daily Purchase Report' },
  { id: 'monthly', label: 'Monthly Purchase Report' },
  { id: 'vendor', label: 'Vendor-wise Purchase Report' },
  { id: 'product', label: 'Product-wise Purchase Report' },
  { id: 'category', label: 'Category-wise Purchase Report' },
  { id: 'store', label: 'Store / Warehouse Purchase Report' },
  { id: 'outstanding', label: 'Outstanding PO Report' },
  { id: 'pending_approval', label: 'Pending Approval Report' },
  { id: 'delayed', label: 'Delayed & Overdue Delivery Report' },
  { id: 'grn', label: 'GRN Receipt & QC Report' },
  { id: 'inventory', label: 'Inventory & Reorder Report' },
  { id: 'gst', label: 'GST Input Tax Summary Report' },
  { id: 'vendor_perf', label: 'Vendor Performance Scorecard' },
] as const;

type ReportId = (typeof REPORT_TYPES)[number]['id'];

export const ReportsModule: React.FC<ReportsModuleProps> = ({ data }) => {
  const [reportId, setReportId] = useState<ReportId>('monthly');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const activeTitle = REPORT_TYPES.find((r) => r.id === reportId)?.label || 'Procurement Report';

  const { headers, rows } = useMemo<{ headers: string[]; rows: Array<Array<string | number>> }>(() => {
    const inRange = (d: string) => (!dateFrom || d >= dateFrom) && (!dateTo || d <= dateTo);
    const validPos = data.purchaseOrders.filter(
      (p) => p.approvalStatus !== 'CANCELLED' && p.approvalStatus !== 'REJECTED' && inRange(p.poDate)
    );
    const todayIso = new Date().toISOString().slice(0, 10);

    switch (reportId) {
      case 'daily': {
        const m = new Map<string, { count: number; qty: number; value: number }>();
        validPos.forEach((p) => {
          const prev = m.get(p.poDate) || { count: 0, qty: 0, value: 0 };
          prev.count += 1;
          prev.qty += p.totalQty;
          prev.value += p.totalPoValue;
          m.set(p.poDate, prev);
        });
        return {
          headers: ['PO Date', 'PO Count', 'Total Units', 'Total Value (₹)'],
          rows: Array.from(m.entries())
            .sort(([a], [b]) => b.localeCompare(a))
            .map(([d, v]) => [formatDateIN(d), v.count, v.qty, Math.round(v.value)]),
        };
      }
      case 'monthly': {
        const m = new Map<string, { count: number; taxable: number; gst: number; total: number }>();
        validPos.forEach((p) => {
          const ym = p.poDate.slice(0, 7);
          const prev = m.get(ym) || { count: 0, taxable: 0, gst: 0, total: 0 };
          prev.count += 1;
          prev.taxable += p.taxableAmount;
          prev.gst += p.cgstAmount + p.sgstAmount + p.igstAmount;
          prev.total += p.totalPoValue;
          m.set(ym, prev);
        });
        return {
          headers: ['Month', 'PO Count', 'Taxable Value (₹)', 'Total GST (₹)', 'Gross PO Value (₹)'],
          rows: Array.from(m.entries())
            .sort(([a], [b]) => b.localeCompare(a))
            .map(([ym, v]) => [getMonthLabel(`${ym}-01`), v.count, Math.round(v.taxable), Math.round(v.gst), Math.round(v.total)]),
        };
      }
      case 'vendor': {
        const m = new Map<string, { code: string; name: string; count: number; total: number }>();
        validPos.forEach((p) => {
          const prev = m.get(p.vendorId) || { code: p.vendorCode, name: p.vendorName, count: 0, total: 0 };
          prev.count += 1;
          prev.total += p.totalPoValue;
          m.set(p.vendorId, prev);
        });
        return {
          headers: ['Vendor Code', 'Vendor Name', 'PO Count', 'Total Spend (₹)'],
          rows: Array.from(m.values())
            .sort((a, b) => b.total - a.total)
            .map((v) => [v.code, v.name, v.count, Math.round(v.total)]),
        };
      }
      case 'product': {
        const m = new Map<string, { sku: string; name: string; qty: number; total: number }>();
        validPos.forEach((p) =>
          p.items.forEach((it) => {
            const prev = m.get(it.sku) || { sku: it.sku, name: it.productName, qty: 0, total: 0 };
            prev.qty += it.orderedQty;
            prev.total += it.lineTotal;
            m.set(it.sku, prev);
          })
        );
        return {
          headers: ['SKU', 'Product Name', 'Ordered Qty', 'Total Value (₹)'],
          rows: Array.from(m.values())
            .sort((a, b) => b.total - a.total)
            .map((v) => [v.sku, v.name, v.qty, Math.round(v.total)]),
        };
      }
      case 'category': {
        const m = new Map<string, { lines: number; qty: number; total: number }>();
        validPos.forEach((p) =>
          p.items.forEach((it) => {
            const prev = m.get(it.categoryName) || { lines: 0, qty: 0, total: 0 };
            prev.lines += 1;
            prev.qty += it.orderedQty;
            prev.total += it.lineTotal;
            m.set(it.categoryName, prev);
          })
        );
        return {
          headers: ['Category', 'PO Lines', 'Ordered Qty', 'Total Spend (₹)'],
          rows: Array.from(m.entries())
            .sort((a, b) => b[1].total - a[1].total)
            .map(([cat, v]) => [cat, v.lines, v.qty, Math.round(v.total)]),
        };
      }
      case 'store': {
        const m = new Map<string, { plant: string; name: string; count: number; total: number }>();
        validPos.forEach((p) => {
          const prev = m.get(p.plantCode) || { plant: p.plantCode, name: p.locationName, count: 0, total: 0 };
          prev.count += 1;
          prev.total += p.totalPoValue;
          m.set(p.plantCode, prev);
        });
        return {
          headers: ['Plant Code', 'Store / Warehouse', 'PO Count', 'Total Value (₹)'],
          rows: Array.from(m.values())
            .sort((a, b) => b.total - a.total)
            .map((v) => [v.plant, v.name, v.count, Math.round(v.total)]),
        };
      }
      case 'outstanding': {
        const out = validPos.filter((p) => p.approvalStatus === 'APPROVED' && p.deliveryStatus !== 'FULLY_DELIVERED');
        return {
          headers: ['PO #', 'Vendor', 'Plant', 'Exp. Delivery', 'Ordered Qty', 'Received Qty', 'Balance Qty', 'PO Value (₹)'],
          rows: out.map((p) => {
            const rec = p.items.reduce((s, i) => s + i.receivedQty, 0);
            return [p.poNumber, p.vendorName, p.plantCode, formatDateIN(p.expectedDeliveryDate), p.totalQty, rec, Math.max(0, p.totalQty - rec), Math.round(p.totalPoValue)];
          }),
        };
      }
      case 'pending_approval': {
        const pend = data.purchaseOrders.filter((p) =>
          ['PENDING_L1', 'PENDING_L2', 'PENDING_FINAL'].includes(p.approvalStatus) && inRange(p.poDate)
        );
        return {
          headers: ['PO #', 'PO Date', 'Vendor', 'Stage', 'Created By', 'Total Value (₹)'],
          rows: pend.map((p) => [p.poNumber, formatDateIN(p.poDate), p.vendorName, p.approvalStatus, p.createdByName, Math.round(p.totalPoValue)]),
        };
      }
      case 'delayed': {
        const del = validPos.filter(
          (p) =>
            p.deliveryStatus === 'OVERDUE' ||
            p.deliveryStatus === 'DELAYED' ||
            (p.approvalStatus === 'APPROVED' && p.deliveryStatus !== 'FULLY_DELIVERED' && p.expectedDeliveryDate < todayIso)
        );
        return {
          headers: ['PO #', 'Vendor', 'Plant', 'Expected Date', 'Status', 'Total Value (₹)'],
          rows: del.map((p) => [p.poNumber, p.vendorName, p.plantCode, formatDateIN(p.expectedDeliveryDate), p.deliveryStatus, Math.round(p.totalPoValue)]),
        };
      }
      case 'grn': {
        const grns = data.grns.filter((g) => inRange(g.receiptDate));
        return {
          headers: ['GRN #', 'Date', 'PO #', 'Vendor', 'Plant', 'Received', 'Accepted', 'Rejected/Damaged', 'Shortage'],
          rows: grns.map((g) => [g.grnNumber, formatDateIN(g.receiptDate), g.poNumber, g.vendorName, g.plantCode, g.totalReceivedQty, g.totalAcceptedQty, g.totalRejectedQty + g.totalDamagedQty, g.totalShortageQty]),
        };
      }
      case 'inventory': {
        return {
          headers: ['SKU', 'Product', 'Plant', 'Available', 'Reserved', 'Ordered', 'Reorder Level', 'Alert'],
          rows: data.inventory.map((i) => [
            i.sku,
            i.productName,
            i.plantCode,
            i.availableStock,
            i.reservedStock,
            i.orderedStock,
            i.reorderLevel,
            i.availableStock <= i.reorderLevel ? 'BELOW REORDER' : 'OK',
          ]),
        };
      }
      case 'gst': {
        const m = new Map<string, { taxable: number; cgst: number; sgst: number; igst: number }>();
        validPos.forEach((p) =>
          p.items.forEach((it) => {
            const key = `${it.gstPct}% GST`;
            const prev = m.get(key) || { taxable: 0, cgst: 0, sgst: 0, igst: 0 };
            prev.taxable += it.taxableValue;
            prev.cgst += it.cgstAmount;
            prev.sgst += it.sgstAmount;
            prev.igst += it.igstAmount;
            m.set(key, prev);
          })
        );
        return {
          headers: ['GST Slab', 'Taxable Value (₹)', 'CGST (₹)', 'SGST (₹)', 'IGST (₹)', 'Total Tax (₹)'],
          rows: Array.from(m.entries()).map(([slab, v]) => [
            slab,
            Math.round(v.taxable),
            Math.round(v.cgst),
            Math.round(v.sgst),
            Math.round(v.igst),
            Math.round(v.cgst + v.sgst + v.igst),
          ]),
        };
      }
      case 'vendor_perf': {
        return {
          headers: ['Vendor Code', 'Vendor Name', 'Total POs', 'Delivered POs', 'Overdue POs', 'On-Time Rate %', 'Spend (₹)'],
          rows: data.vendors.map((v) => {
            const vPos = validPos.filter((p) => p.vendorId === v.id);
            const del = vPos.filter((p) => p.deliveryStatus === 'FULLY_DELIVERED').length;
            const ov = vPos.filter((p) => p.deliveryStatus === 'OVERDUE').length;
            const rate = vPos.length > 0 ? Math.round(((vPos.length - ov) / vPos.length) * 100) : 100;
            const spend = vPos.reduce((s, p) => s + p.totalPoValue, 0);
            return [v.vendorCode, v.companyName, vPos.length, del, ov, `${rate}%`, Math.round(spend)];
          }),
        };
      }
    }
  }, [reportId, data, dateFrom, dateTo]);

  const handleExportExcel = () => {
    const objRows = rows.map((r) => {
      const obj: Record<string, string | number> = {};
      headers.forEach((h, idx) => {
        obj[h] = r[idx];
      });
      return obj;
    });
    exportRowsToExcel(objRows, activeTitle.slice(0, 30), `Report_${reportId}_${new Date().toISOString().slice(0, 10)}`);
  };

  const handleExportPdf = () => {
    exportTableToPDF(activeTitle, headers, rows, `Report_${reportId}_${new Date().toISOString().slice(0, 10)}`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Procurement Reports & Analytics</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            13 live enterprise reports with date filters and Excel / PDF export
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-md whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" /> Export Excel
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md whitespace-nowrap shrink-0"
          >
            <FileText className="w-3.5 h-3.5" /> Export PDF
          </button>
        </div>
      </div>

      {/* Report Selector + Date Filter */}
      <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center gap-3 text-xs">
        <select
          value={reportId}
          onChange={(e) => setReportId(e.target.value as ReportId)}
          className="flex-1 min-w-[240px] px-3 py-1.5 border border-slate-200 rounded-md bg-white font-medium text-slate-800"
        >
          {REPORT_TYPES.map((r) => (
            <option key={r.id} value={r.id}>{r.label}</option>
          ))}
        </select>
        <div className="flex items-center gap-2">
          <span className="text-slate-500">From:</span>
          <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="px-2 py-1.5 border border-slate-200 rounded-md" />
          <span className="text-slate-500">To:</span>
          <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="px-2 py-1.5 border border-slate-200 rounded-md" />
        </div>
      </div>

      {/* Report Data Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">{activeTitle}</h2>
          <span className="text-xs text-slate-500 tabular-nums">{rows.length} row(s)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs whitespace-nowrap">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                {headers.map((h) => (
                  <th key={h} className={`px-3.5 py-2.5 font-medium ${h.includes('₹') || h.includes('Qty') || h.includes('Count') || h.includes('Rate') ? 'text-right' : 'text-left'}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r, rIdx) => (
                <tr key={rIdx} className="hover:bg-slate-50">
                  {r.map((cell, cIdx) => {
                    const hdr = headers[cIdx];
                    const isCurrency = hdr.includes('₹');
                    const isNumeric = typeof cell === 'number' || hdr.includes('%');
                    return (
                      <td key={cIdx} className={`px-3.5 py-2 ${isNumeric ? 'text-right tabular-nums' : 'text-left'} ${cIdx === 0 ? 'font-medium text-slate-900' : 'text-slate-700'}`}>
                        {isCurrency && typeof cell === 'number' ? formatINR(cell) : cell}
                      </td>
                    );
                  })}
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={headers.length} className="px-4 py-8 text-center text-slate-400">No matching records for this report and date range.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
