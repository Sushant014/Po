import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Download,
  Printer,
  Plus,
  Settings2,
  Edit3,
  Trash2,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react';
import { PoTrackingEntry, RoleCode } from '../../types/erp';
import {
  addPoTrackingSchedule,
  deletePoTrackingEntry,
  ErpDataSnapshot,
  saveRegisterFieldConfig,
  updatePoTrackingEntry,
} from '../../lib/erpService';
import { computeTrackingStatus } from '../../lib/procurementEngine';
import { formatDateIN, getISOWeek, getMonthLabel } from '../../lib/format';
import { exportRowsToExcel, exportTableToPDF } from '../../lib/exports';
import { StatusTag } from '../StatusIndicator';

interface PoTrackingRegisterModuleProps {
  data: ErpDataSnapshot;
  activeRole: RoleCode;
  globalSearch: string;
  onOpenPo: (poId: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

const PAGE_SIZE = 20;

export const PoTrackingRegisterModule: React.FC<PoTrackingRegisterModuleProps> = ({
  data,
  activeRole,
  globalSearch,
  onOpenPo,
  onRefresh,
  onToast,
}) => {
  const canEdit = ['SUPER_ADMIN', 'PURCHASE_MANAGER', 'PURCHASE_EXEC', 'WAREHOUSE_MANAGER', 'STORE_MANAGER'].includes(activeRole);
  const canAddOrConfig = ['SUPER_ADMIN', 'PURCHASE_MANAGER'].includes(activeRole);

  // Filters
  const [search, setSearch] = useState(globalSearch);
  const [plantFilter, setPlantFilter] = useState('ALL');
  const [vendorFilter, setVendorFilter] = useState('ALL');
  const [monthFilter, setMonthFilter] = useState('ALL');
  const [weekFilter, setWeekFilter] = useState('ALL');
  const [groupFilter, setGroupFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingRow, setEditingRow] = useState<PoTrackingEntry | null>(null);
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [busy, setBusy] = useState(false);

  // Add split delivery state
  const [addPoId, setAddPoId] = useState('');
  const [addItemIdx, setAddItemIdx] = useState(0);
  const [addDeliveryDate, setAddDeliveryDate] = useState(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
  const [addAppDate, setAddAppDate] = useState('');
  const [addSp, setAddSp] = useState('SP-SPLIT');
  const [addSize, setAddSize] = useState('');
  const [addPattern, setAddPattern] = useState('');
  const [addQty, setAddQty] = useState(10);
  const [addRemarks, setAddRemarks] = useState('Split delivery schedule');

  // Edit row state
  const [editForm, setEditForm] = useState({
    plantReceiving: '',
    plantCode: '',
    deliveryDate: '',
    appDate: '',
    sp: '',
    size: '',
    pattern: '',
    scheduledQty: 1,
    remarks: '',
    manualDelayFlag: false,
    customFields: {} as Record<string, string>,
  });

  // Config column state
  const [spMeaning, setSpMeaning] = useState('');
  const [appDateMeaning, setAppDateMeaning] = useState('');
  const [newColKey, setNewColKey] = useState('');
  const [newColLabel, setNewColLabel] = useState('');
  const [newColNote, setNewColNote] = useState('');

  useEffect(() => {
    setSearch(globalSearch);
    setPage(1);
  }, [globalSearch]);

  const customColumns = useMemo(
    () => data.registerConfigs.filter((c) => !c.isCore && c.isVisible),
    [data.registerConfigs]
  );

  const spConfig = data.registerConfigs.find((c) => c.fieldKey === 'sp');
  const appDateConfig = data.registerConfigs.find((c) => c.fieldKey === 'app_date');

  const enrichedRows = useMemo(() => {
    return data.poTracking.map((entry) => ({
      entry,
      month: getMonthLabel(entry.deliveryDate),
      week: `W${String(getISOWeek(entry.deliveryDate)).padStart(2, '0')}`,
      computedStatus: computeTrackingStatus(entry),
    }));
  }, [data.poTracking]);

  // Top 7 Summary KPIs
  const summaryKpis = useMemo(() => {
    const uniquePos = new Set(enrichedRows.map((r) => r.entry.poId)).size;
    const totalPendingQty = enrichedRows.reduce((s, r) => s + r.entry.stillToBeDelivered, 0);
    const totalScheduledQty = enrichedRows.reduce((s, r) => s + r.entry.scheduledQty, 0);
    const overdueCount = enrichedRows.filter((r) => r.computedStatus === 'Overdue').length;
    const delayedCount = enrichedRows.filter((r) => r.computedStatus === 'Delayed').length;
    const partialCount = enrichedRows.filter((r) => r.computedStatus === 'Partially Delivered').length;
    const deliveredCount = enrichedRows.filter((r) => r.computedStatus === 'Fully Delivered').length;
    return [
      { label: 'Tracked POs', value: uniquePos },
      { label: 'Schedule Lines', value: enrichedRows.length },
      { label: 'Total Scheduled Qty', value: totalScheduledQty },
      { label: 'Still to Be Delivered', value: totalPendingQty },
      { label: 'Partially Delivered', value: partialCount },
      { label: 'Delayed / Overdue', value: overdueCount + delayedCount, danger: overdueCount + delayedCount > 0 },
      { label: 'Fully Delivered', value: deliveredCount, good: true },
    ];
  }, [enrichedRows]);

  const filterOptions = useMemo(() => {
    return {
      plants: Array.from(new Set(enrichedRows.map((r) => r.entry.plantReceiving))).sort(),
      vendors: Array.from(new Set(enrichedRows.map((r) => r.entry.vendorSupplyingPlant))).sort(),
      months: Array.from(new Set(enrichedRows.map((r) => r.month))),
      weeks: Array.from(new Set(enrichedRows.map((r) => r.week))).sort(),
      groups: Array.from(new Set(enrichedRows.map((r) => r.entry.materialGroup))).sort(),
    };
  }, [enrichedRows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedRows.filter((r) => {
      if (plantFilter !== 'ALL' && r.entry.plantReceiving !== plantFilter) return false;
      if (vendorFilter !== 'ALL' && r.entry.vendorSupplyingPlant !== vendorFilter) return false;
      if (monthFilter !== 'ALL' && r.month !== monthFilter) return false;
      if (weekFilter !== 'ALL' && r.week !== weekFilter) return false;
      if (groupFilter !== 'ALL' && r.entry.materialGroup !== groupFilter) return false;
      if (statusFilter !== 'ALL' && r.computedStatus !== statusFilter) return false;
      if (
        q &&
        !`${r.entry.poNumber} ${r.entry.vendorSupplyingPlant} ${r.entry.eanUpc} ${r.entry.shortText} ${r.entry.sku} ${r.entry.plantReceiving}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [enrichedRows, search, plantFilter, vendorFilter, monthFilter, weekFilter, groupFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const handleOpenEdit = (row: PoTrackingEntry) => {
    setEditingRow(row);
    setEditForm({
      plantReceiving: row.plantReceiving,
      plantCode: row.plantCode,
      deliveryDate: row.deliveryDate,
      appDate: row.appDate || '',
      sp: row.sp || '',
      size: row.size || '',
      pattern: row.pattern || '',
      scheduledQty: row.scheduledQty,
      remarks: row.remarks || '',
      manualDelayFlag: Boolean(row.manualDelayFlag),
      customFields: { ...(row.customFields || {}) },
    });
  };

  const handleSaveEdit = async () => {
    if (!editingRow) return;
    setBusy(true);
    try {
      await updatePoTrackingEntry(editingRow, editForm, activeRole);
      setEditingRow(null);
      await onRefresh();
      onToast(`Updated tracking schedule for ${editingRow.poNumber}.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRow = async (row: PoTrackingEntry) => {
    setBusy(true);
    try {
      await deletePoTrackingEntry(row, activeRole);
      await onRefresh();
      onToast('Deleted unreceived schedule row.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Cannot delete tracking row.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAddSplit = async () => {
    const po = data.purchaseOrders.find((p) => p.id === addPoId);
    if (!po) {
      onToast('Please select a Purchase Order.', 'error');
      return;
    }
    setBusy(true);
    try {
      await addPoTrackingSchedule({
        po,
        poItemIndex: addItemIdx,
        deliveryDate: addDeliveryDate,
        appDate: addAppDate,
        sp: addSp,
        size: addSize,
        pattern: addPattern,
        scheduledQty: addQty,
        remarks: addRemarks,
        activeRole,
      });
      setShowAddModal(false);
      await onRefresh();
      onToast(`Split delivery schedule added for ${po.poNumber}.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to add split schedule.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveConfig = async () => {
    setBusy(true);
    try {
      if (spMeaning.trim()) {
        await saveRegisterFieldConfig('sp', 'SP', spMeaning.trim(), true, 12);
      }
      if (appDateMeaning.trim()) {
        await saveRegisterFieldConfig('app_date', 'App. Date', appDateMeaning.trim(), true, 7);
      }
      if (newColKey.trim() && newColLabel.trim()) {
        await saveRegisterFieldConfig(newColKey, newColLabel, newColNote, false, 50 + customColumns.length);
        setNewColKey('');
        setNewColLabel('');
        setNewColNote('');
      }
      await onRefresh();
      setShowConfigModal(false);
      onToast('PO Tracking Register column settings updated.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save column settings.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleExportExcel = () => {
    exportRowsToExcel(
      filtered.map(({ entry, month, week, computedStatus }) => {
        const base: Record<string, string | number> = {
          Plant: entry.plantReceiving,
          'Vendor / Supplying Plant': entry.vendorSupplyingPlant,
          'Purchasing Document': entry.poNumber,
          'Plant (Code)': entry.plantCode,
          'Delivery Date': formatDateIN(entry.deliveryDate),
          Month: month,
          'App. Date': entry.appDate ? formatDateIN(entry.appDate) : '',
          Week: week,
          'Material Group': entry.materialGroup,
          'EAN / UPC': entry.eanUpc,
          'Short Text': entry.shortText,
          SP: entry.sp || '',
          Size: entry.size || '',
          Pattern: entry.pattern || '',
          'Still to Be Delivered': entry.stillToBeDelivered,
          Remarks: entry.remarks || '',
          'Delivery Status': computedStatus,
        };
        customColumns.forEach((c) => {
          base[c.displayLabel] = entry.customFields?.[c.fieldKey] || '';
        });
        return base;
      }),
      'PO Tracking Register',
      `PO_Tracking_Register_${new Date().toISOString().slice(0, 10)}`
    );
  };

  const handleExportPdf = () => {
    const headers = [
      'Plant',
      'Vendor / Supplying Plant',
      'Purchasing Document',
      'Plant',
      'Delivery Date',
      'Month',
      'App. Date',
      'Week',
      'Material Group',
      'EAN / UPC',
      'Short Text',
      'SP',
      'Size',
      'Pattern',
      'Still to Be Delivered',
      'Remarks',
    ];
    const body = filtered.map(({ entry, month, week }) => [
      entry.plantReceiving,
      entry.vendorSupplyingPlant,
      entry.poNumber,
      entry.plantCode,
      formatDateIN(entry.deliveryDate),
      month,
      entry.appDate ? formatDateIN(entry.appDate) : '—',
      week,
      entry.materialGroup,
      entry.eanUpc,
      entry.shortText,
      entry.sp || '—',
      entry.size || '—',
      entry.pattern || '—',
      entry.stillToBeDelivered,
      entry.remarks || '—',
    ]);
    exportTableToPDF(
      'PO Tracking Register',
      headers,
      body,
      `PO_Tracking_Register_${new Date().toISOString().slice(0, 10)}`
    );
  };

  const selectedAddPo = data.purchaseOrders.find((p) => p.id === addPoId);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">PO Tracking Register & Delivery Monitoring</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Synchronized line-level delivery register · Click any Purchasing Document to inspect the full PO
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canAddOrConfig && (
            <button
              type="button"
              onClick={() => {
                setSpMeaning(spConfig?.meaningNote || 'Supplying Plant / Selling Price / Special Pack code');
                setAppDateMeaning(appDateConfig?.meaningNote || 'Application / Dock Appointment Date');
                setShowConfigModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-md whitespace-nowrap shrink-0"
            >
              <Settings2 className="w-3.5 h-3.5" /> Configure Columns
            </button>
          )}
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
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-md whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" /> Export PDF
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-md whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" /> Print
          </button>
          {canAddOrConfig && (
            <button
              type="button"
              onClick={() => {
                const firstPo = data.purchaseOrders.find((p) => p.approvalStatus !== 'CANCELLED');
                setAddPoId(firstPo?.id || '');
                setAddItemIdx(0);
                setShowAddModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> Add Split Schedule
            </button>
          )}
        </div>
      </div>

      {/* Top 7 Summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3">
        {summaryKpis.map((k) => (
          <div key={k.label} className="bg-white border border-slate-200 rounded-lg p-3">
            <p className="text-[11px] font-medium text-slate-500 truncate">{k.label}</p>
            <p
              className={`text-lg font-semibold mt-1 tabular-nums ${
                k.danger ? 'text-red-600' : k.good ? 'text-emerald-700' : 'text-slate-900'
              }`}
            >
              {k.value.toLocaleString('en-IN')}
            </p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-8 gap-2 text-xs no-print">
        <div className="relative lg:col-span-2">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search PO #, EAN/UPC, Short Text..."
            className="w-full pl-8 pr-2.5 py-1.5 border border-slate-200 rounded-md"
          />
        </div>
        <select
          value={plantFilter}
          onChange={(e) => {
            setPlantFilter(e.target.value);
            setPage(1);
          }}
          className="px-2 py-1.5 border border-slate-200 rounded-md bg-white"
        >
          <option value="ALL">All Plants</option>
          {filterOptions.plants.map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select>
        <select
          value={vendorFilter}
          onChange={(e) => {
            setVendorFilter(e.target.value);
            setPage(1);
          }}
          className="px-2 py-1.5 border border-slate-200 rounded-md bg-white"
        >
          <option value="ALL">All Vendors</option>
          {filterOptions.vendors.map((v) => (
            <option key={v} value={v}>{v.slice(0, 32)}</option>
          ))}
        </select>
        <select
          value={monthFilter}
          onChange={(e) => {
            setMonthFilter(e.target.value);
            setPage(1);
          }}
          className="px-2 py-1.5 border border-slate-200 rounded-md bg-white"
        >
          <option value="ALL">All Months</option>
          {filterOptions.months.map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
        <select
          value={weekFilter}
          onChange={(e) => {
            setWeekFilter(e.target.value);
            setPage(1);
          }}
          className="px-2 py-1.5 border border-slate-200 rounded-md bg-white"
        >
          <option value="ALL">All Weeks</option>
          {filterOptions.weeks.map((w) => (
            <option key={w} value={w}>{w}</option>
          ))}
        </select>
        <select
          value={groupFilter}
          onChange={(e) => {
            setGroupFilter(e.target.value);
            setPage(1);
          }}
          className="px-2 py-1.5 border border-slate-200 rounded-md bg-white"
        >
          <option value="ALL">All Material Groups</option>
          {filterOptions.groups.map((g) => (
            <option key={g} value={g}>{g}</option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="px-2 py-1.5 border border-slate-200 rounded-md bg-white"
        >
          <option value="ALL">All Statuses</option>
          <option value="Not Yet Dispatched">Not Yet Dispatched</option>
          <option value="Scheduled">Scheduled</option>
          <option value="Partially Delivered">Partially Delivered</option>
          <option value="Fully Delivered">Fully Delivered</option>
          <option value="Delayed">Delayed</option>
          <option value="Overdue">Overdue</option>
        </select>
      </div>

      {/* Spreadsheet-style 16+ Column Register Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-[11px] whitespace-nowrap border-collapse">
            <thead className="bg-slate-100 text-slate-700 border-b border-slate-200">
              <tr>
                <th className="px-2.5 py-2 text-left font-semibold border-r border-slate-200">Plant</th>
                <th className="px-2.5 py-2 text-left font-semibold border-r border-slate-200">
                  Vendor / Supplying Plant
                </th>
                <th className="px-2.5 py-2 text-left font-semibold border-r border-slate-200 sticky left-0 z-10 bg-slate-100">
                  Purchasing Document
                </th>
                <th className="px-2.5 py-2 text-left font-semibold border-r border-slate-200">Plant</th>
                <th className="px-2.5 py-2 text-left font-semibold border-r border-slate-200">Delivery Date</th>
                <th className="px-2.5 py-2 text-left font-semibold border-r border-slate-200">Month</th>
                <th
                  className="px-2.5 py-2 text-left font-semibold border-r border-slate-200"
                  title={appDateConfig?.meaningNote || 'Appointment / Application Date'}
                >
                  App. Date
                </th>
                <th className="px-2.5 py-2 text-left font-semibold border-r border-slate-200">Week</th>
                <th className="px-2.5 py-2 text-left font-semibold border-r border-slate-200">Material Group</th>
                <th className="px-2.5 py-2 text-left font-semibold border-r border-slate-200">EAN / UPC</th>
                <th className="px-2.5 py-2 text-left font-semibold border-r border-slate-200">Short Text</th>
                <th
                  className="px-2.5 py-2 text-left font-semibold border-r border-slate-200"
                  title={spConfig?.meaningNote || 'Supplying Plant / Selling Price / Special Pack'}
                >
                  SP
                </th>
                <th className="px-2.5 py-2 text-left font-semibold border-r border-slate-200">Size</th>
                <th className="px-2.5 py-2 text-left font-semibold border-r border-slate-200">Pattern</th>
                <th className="px-2.5 py-2 text-right font-semibold border-r border-slate-200">Still to Be Delivered</th>
                <th className="px-2.5 py-2 text-left font-semibold border-r border-slate-200">Remarks</th>
                <th className="px-2.5 py-2 text-left font-semibold border-r border-slate-200">Status</th>
                {customColumns.map((col) => (
                  <th key={col.id} className="px-2.5 py-2 text-left font-semibold border-r border-slate-200" title={col.meaningNote}>
                    {col.displayLabel}
                  </th>
                ))}
                {canEdit && <th className="px-2.5 py-2 text-right font-semibold no-print">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginated.map(({ entry, month, week, computedStatus }) => (
                <tr key={entry.id} className="hover:bg-blue-50/40">
                  <td className="px-2.5 py-2 font-mono text-slate-700 border-r border-slate-100">{entry.plantReceiving}</td>
                  <td className="px-2.5 py-2 text-slate-800 border-r border-slate-100 max-w-[200px] truncate">
                    {entry.vendorSupplyingPlant}
                  </td>
                  <td className="px-2.5 py-2 font-mono border-r border-slate-100 sticky left-0 bg-white">
                    <button
                      type="button"
                      onClick={() => onOpenPo(entry.poId)}
                      className="text-blue-600 hover:underline font-semibold"
                    >
                      {entry.poNumber}
                    </button>
                  </td>
                  <td className="px-2.5 py-2 font-mono text-slate-600 border-r border-slate-100">{entry.plantCode}</td>
                  <td className="px-2.5 py-2 tabular-nums text-slate-700 border-r border-slate-100">{formatDateIN(entry.deliveryDate)}</td>
                  <td className="px-2.5 py-2 text-slate-600 border-r border-slate-100">{month}</td>
                  <td className="px-2.5 py-2 tabular-nums text-slate-600 border-r border-slate-100">
                    {entry.appDate ? formatDateIN(entry.appDate) : '—'}
                  </td>
                  <td className="px-2.5 py-2 font-mono text-slate-600 border-r border-slate-100">{week}</td>
                  <td className="px-2.5 py-2 text-slate-700 border-r border-slate-100">{entry.materialGroup}</td>
                  <td className="px-2.5 py-2 font-mono text-slate-600 border-r border-slate-100">{entry.eanUpc}</td>
                  <td className="px-2.5 py-2 text-slate-900 font-medium border-r border-slate-100 max-w-[210px] truncate">
                    {entry.shortText}
                  </td>
                  <td className="px-2.5 py-2 font-mono text-slate-700 border-r border-slate-100">{entry.sp || '—'}</td>
                  <td className="px-2.5 py-2 text-slate-600 border-r border-slate-100">{entry.size || '—'}</td>
                  <td className="px-2.5 py-2 text-slate-600 border-r border-slate-100">{entry.pattern || '—'}</td>
                  <td className="px-2.5 py-2 text-right font-semibold tabular-nums border-r border-slate-100">
                    <span className={entry.stillToBeDelivered > 0 ? 'text-slate-900' : 'text-emerald-700'}>
                      {entry.stillToBeDelivered}
                    </span>
                    <span className="text-[10px] text-slate-400 font-normal"> / {entry.scheduledQty}</span>
                  </td>
                  <td className="px-2.5 py-2 text-slate-600 border-r border-slate-100 max-w-[180px] truncate">
                    {entry.remarks || '—'}
                  </td>
                  <td className="px-2.5 py-2 border-r border-slate-100">
                    <StatusTag status={computedStatus} />
                  </td>
                  {customColumns.map((col) => (
                    <td key={col.id} className="px-2.5 py-2 text-slate-600 border-r border-slate-100">
                      {entry.customFields?.[col.fieldKey] || '—'}
                    </td>
                  ))}
                  {canEdit && (
                    <td className="px-2.5 py-2 text-right no-print">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(entry)}
                          className="p-1 text-slate-500 hover:text-blue-600"
                          title="Edit Schedule Row"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        {canAddOrConfig && entry.receivedQty === 0 && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleDeleteRow(entry)}
                            className="p-1 text-slate-400 hover:text-red-600"
                            title="Delete Unreceived Row"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
              {paginated.length === 0 && (
                <tr>
                  <td colSpan={18 + customColumns.length} className="px-4 py-8 text-center text-slate-400">
                    No tracking schedules match the active filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600 no-print">
          <span>
            Showing <strong className="tabular-nums">{filtered.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1}</strong>–
            <strong className="tabular-nums">{Math.min(page * PAGE_SIZE, filtered.length)}</strong> of{' '}
            <strong className="tabular-nums">{filtered.length}</strong> entries
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1 rounded border border-slate-200 bg-white disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="tabular-nums">
              Page {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1 rounded border border-slate-200 bg-white disabled:opacity-40"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Edit Row Modal */}
      {editingRow && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg max-w-lg w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Edit Tracking Row · <span className="font-mono">{editingRow.poNumber}</span>
              </h3>
              <button type="button" onClick={() => setEditingRow(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Delivery Date</label>
                <input
                  type="date"
                  value={editForm.deliveryDate}
                  onChange={(e) => setEditForm({ ...editForm, deliveryDate: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">App. Date</label>
                <input
                  type="date"
                  value={editForm.appDate}
                  onChange={(e) => setEditForm({ ...editForm, appDate: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">SP</label>
                <input
                  type="text"
                  value={editForm.sp}
                  onChange={(e) => setEditForm({ ...editForm, sp: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Scheduled Qty (Rec: {editingRow.receivedQty})</label>
                <input
                  type="number"
                  min={Math.max(1, editingRow.receivedQty)}
                  value={editForm.scheduledQty}
                  onChange={(e) => setEditForm({ ...editForm, scheduledQty: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded tabular-nums"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Size</label>
                <input
                  type="text"
                  value={editForm.size}
                  onChange={(e) => setEditForm({ ...editForm, size: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Pattern</label>
                <input
                  type="text"
                  value={editForm.pattern}
                  onChange={(e) => setEditForm({ ...editForm, pattern: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Remarks</label>
                <input
                  type="text"
                  value={editForm.remarks}
                  onChange={(e) => setEditForm({ ...editForm, remarks: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded"
                />
              </div>
              {customColumns.map((col) => (
                <div key={col.id}>
                  <label className="block font-medium text-slate-700 mb-1">{col.displayLabel}</label>
                  <input
                    type="text"
                    value={editForm.customFields[col.fieldKey] || ''}
                    onChange={(e) =>
                      setEditForm({
                        ...editForm,
                        customFields: { ...editForm.customFields, [col.fieldKey]: e.target.value },
                      })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded"
                  />
                </div>
              ))}
              <label className="col-span-2 flex items-center gap-2 text-xs text-slate-700 pt-1">
                <input
                  type="checkbox"
                  checked={editForm.manualDelayFlag}
                  onChange={(e) => setEditForm({ ...editForm, manualDelayFlag: e.target.checked })}
                />
                Flag delivery as Delayed (transporter / vendor alert)
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setEditingRow(null)} className="px-3 py-1.5 text-xs bg-slate-100 rounded-md">
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleSaveEdit}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Split Schedule Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg max-w-md w-full p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <h3 className="text-sm font-semibold text-slate-900">Add Split Delivery Schedule</h3>
              <button type="button" onClick={() => setShowAddModal(false)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Purchasing Document (PO)</label>
                <select
                  value={addPoId}
                  onChange={(e) => {
                    setAddPoId(e.target.value);
                    setAddItemIdx(0);
                  }}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white"
                >
                  {data.purchaseOrders
                    .filter((p) => p.approvalStatus !== 'CANCELLED')
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.poNumber} — {p.vendorName}
                      </option>
                    ))}
                </select>
              </div>
              {selectedAddPo && (
                <div>
                  <label className="block font-medium text-slate-700 mb-1">SKU / Product Line</label>
                  <select
                    value={addItemIdx}
                    onChange={(e) => setAddItemIdx(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white"
                  >
                    {selectedAddPo.items.map((it, idx) => (
                      <option key={idx} value={idx}>
                        {it.sku} — {it.productName}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Delivery Date</label>
                  <input
                    type="date"
                    value={addDeliveryDate}
                    onChange={(e) => setAddDeliveryDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">App. Date</label>
                  <input
                    type="date"
                    value={addAppDate}
                    onChange={(e) => setAddAppDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Scheduled Qty</label>
                  <input
                    type="number"
                    min={1}
                    value={addQty}
                    onChange={(e) => setAddQty(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">SP</label>
                  <input
                    type="text"
                    value={addSp}
                    onChange={(e) => setAddSp(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Remarks</label>
                <input
                  type="text"
                  value={addRemarks}
                  onChange={(e) => setAddRemarks(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setShowAddModal(false)} className="px-3 py-1.5 bg-slate-100 rounded-md">
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleAddSplit}
                className="px-3.5 py-1.5 font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md"
              >
                Add Schedule
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Configure Columns Modal */}
      {showConfigModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg max-w-lg w-full p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <h3 className="text-sm font-semibold text-slate-900">Configure Register Columns & Field Meanings</h3>
              <button type="button" onClick={() => setShowConfigModal(false)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Retained Column "SP" Business Meaning</label>
                <input
                  type="text"
                  value={spMeaning}
                  onChange={(e) => setSpMeaning(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Retained Column "App. Date" Business Meaning</label>
                <input
                  type="text"
                  value={appDateMeaning}
                  onChange={(e) => setAppDateMeaning(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded"
                />
              </div>
              <div className="pt-2 border-t border-slate-200">
                <p className="font-semibold text-slate-800 mb-2">Add Optional Custom Column</p>
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={newColKey}
                    onChange={(e) => setNewColKey(e.target.value)}
                    placeholder="Key (e.g. transporter_lr)"
                    className="px-2.5 py-1.5 border border-slate-200 rounded"
                  />
                  <input
                    type="text"
                    value={newColLabel}
                    onChange={(e) => setNewColLabel(e.target.value)}
                    placeholder="Header Label (e.g. LR Number)"
                    className="px-2.5 py-1.5 border border-slate-200 rounded"
                  />
                </div>
                <input
                  type="text"
                  value={newColNote}
                  onChange={(e) => setNewColNote(e.target.value)}
                  placeholder="Optional helper tooltip"
                  className="mt-2 w-full px-2.5 py-1.5 border border-slate-200 rounded"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setShowConfigModal(false)} className="px-3 py-1.5 bg-slate-100 rounded-md">
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleSaveConfig}
                className="px-3.5 py-1.5 font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md"
              >
                Save Configuration
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
