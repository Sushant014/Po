import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { Plus, Search, Upload, Download, Edit3, X } from 'lucide-react';
import { Product, RoleCode } from '../../types/erp';
import { bulkImportProducts, createOrUpdateProduct, ErpDataSnapshot } from '../../lib/erpService';
import { formatINR } from '../../lib/format';
import { exportRowsToExcel } from '../../lib/exports';
import { StatusTag } from '../StatusIndicator';

interface ProductsModuleProps {
  data: ErpDataSnapshot;
  activeRole: RoleCode;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

const BLANK_PRODUCT = {
  sku: '',
  barcode: '',
  name: '',
  description: '',
  brand: '',
  categoryId: 'cat-staples',
  categoryName: 'Grocery & Staples',
  subcategory: '',
  hsnCode: '1101',
  uom: 'PKT',
  size: '1 KG',
  pattern: 'Standard',
  standardPurchasePrice: 100,
  gstRate: 18,
  moq: 20,
  reorderLevel: 40,
  status: 'ACTIVE' as Product['status'],
};

export const ProductsModule: React.FC<ProductsModuleProps> = ({
  data,
  activeRole,
  onRefresh,
  onToast,
}) => {
  const canEdit = ['SUPER_ADMIN', 'PURCHASE_MANAGER', 'PURCHASE_EXEC'].includes(activeRole);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState(BLANK_PRODUCT);
  const [busy, setBusy] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.products.filter((p) => {
      if (catFilter !== 'ALL' && p.categoryName !== catFilter) return false;
      if (q && !`${p.sku} ${p.barcode} ${p.name} ${p.brand} ${p.hsnCode}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [data.products, search, catFilter]);

  const openAdd = () => {
    const firstCat = data.categories[0];
    setEditing(null);
    setForm({
      ...BLANK_PRODUCT,
      sku: `SKU-${7000 + data.products.length + 1}`,
      barcode: `89070010${String(data.products.length + 1).padStart(5, '0')}`,
      categoryId: firstCat?.id || 'cat-staples',
      categoryName: firstCat?.name || 'Grocery & Staples',
    });
    setShowModal(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setForm({
      sku: p.sku,
      barcode: p.barcode,
      name: p.name,
      description: p.description || '',
      brand: p.brand,
      categoryId: p.categoryId,
      categoryName: p.categoryName,
      subcategory: p.subcategory || '',
      hsnCode: p.hsnCode,
      uom: p.uom,
      size: p.size || '',
      pattern: p.pattern || '',
      standardPurchasePrice: p.standardPurchasePrice,
      gstRate: p.gstRate,
      moq: p.moq,
      reorderLevel: p.reorderLevel,
      status: p.status,
    });
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await createOrUpdateProduct(
        {
          ...form,
          isDemo: editing?.isDemo ?? false,
        },
        editing?.id,
        activeRole
      );
      setShowModal(false);
      await onRefresh();
      onToast(`SKU ${form.sku} saved.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save product.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadTemplate = () => {
    exportRowsToExcel(
      [
        {
          SKU: 'SKU-8001',
          Barcode: '8908001000015',
          Name: 'Organic Jaggery Powder 1kg',
          Brand: 'Sahyadri Farms',
          Category: 'Grocery & Staples',
          HSN: '1701',
          UOM: 'PKT',
          Size: '1 KG',
          Pattern: 'Standy',
          Price: 95,
          GSTRate: 5,
          MOQ: 24,
          ReorderLevel: 50,
        },
      ],
      'Products',
      'SKU_Bulk_Import_Template'
    );
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws);
      if (rows.length === 0) throw new Error('Uploaded Excel file contains no rows.');

      const catByName = new Map(data.categories.map((c) => [c.name.toLowerCase(), c]));
      const fallbackCat = data.categories[0] || { id: 'cat-staples', name: 'Grocery & Staples' };

      const parsed: Array<Omit<Product, 'id' | 'orgId'>> = rows
        .map((r, idx) => {
          const catText = String(r.Category || r.category || '').trim();
          const matchedCat = catByName.get(catText.toLowerCase()) || fallbackCat;
          return {
            sku: String(r.SKU || r.sku || `SKU-IMP-${idx + 1}`).trim(),
            barcode: String(r.Barcode || r.EAN || r.barcode || `89090000${String(idx + 1).padStart(5, '0')}`).trim(),
            name: String(r.Name || r.ProductName || r.name || '').trim(),
            description: String(r.Description || '').trim(),
            brand: String(r.Brand || r.brand || 'House Brand').trim(),
            categoryId: matchedCat.id,
            categoryName: matchedCat.name,
            subcategory: matchedCat.name,
            hsnCode: String(r.HSN || r.hsnCode || '1101').trim(),
            uom: String(r.UOM || r.uom || 'PCS').trim(),
            size: String(r.Size || r.size || 'STD').trim(),
            pattern: String(r.Pattern || r.pattern || 'Standard').trim(),
            standardPurchasePrice: Math.max(0, Number(r.Price || r.standardPurchasePrice || 100)),
            gstRate: Number(r.GSTRate ?? r.gstRate ?? 18),
            moq: Math.max(1, Number(r.MOQ || r.moq || 10)),
            reorderLevel: Math.max(0, Number(r.ReorderLevel || r.reorderLevel || 25)),
            status: 'ACTIVE' as const,
            isDemo: false,
          };
        })
        .filter((p) => p.name.length >= 2);

      if (parsed.length === 0) throw new Error('No valid product rows found (check "Name" column).');
      await bulkImportProducts(parsed, activeRole);
      await onRefresh();
      onToast(`Successfully imported ${parsed.length} SKU(s) from Excel.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Excel import failed.', 'error');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Product & Item Master (SKU Catalog)</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {data.products.length} SKUs · Standard purchase rates, HSN, GST slabs, MOQ & automated reorder thresholds
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-md whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" /> Excel Template
          </button>
          {canEdit && (
            <>
              <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" onChange={handleFileImport} className="hidden" />
              <button
                type="button"
                disabled={busy}
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-md whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" /> Bulk Import (.xlsx)
              </button>
              <button
                type="button"
                onClick={openAdd}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" /> Add Product
              </button>
            </>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap gap-2.5 text-xs">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search SKU, EAN barcode, product name, brand, HSN..."
            className="w-full pl-8 pr-2.5 py-1.5 border border-slate-200 rounded-md"
          />
        </div>
        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="px-2.5 py-1.5 border border-slate-200 rounded-md bg-white"
        >
          <option value="ALL">All Categories</option>
          {data.categories.map((c) => (
            <option key={c.id} value={c.name}>{c.name}</option>
          ))}
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs whitespace-nowrap">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-3 py-2.5 text-left font-medium">SKU / EAN</th>
                <th className="px-3 py-2.5 text-left font-medium">Product Name & Brand</th>
                <th className="px-3 py-2.5 text-left font-medium">Category</th>
                <th className="px-3 py-2.5 text-left font-medium">HSN / UOM</th>
                <th className="px-3 py-2.5 text-left font-medium">Size / Pattern</th>
                <th className="px-3 py-2.5 text-right font-medium">Std Rate</th>
                <th className="px-3 py-2.5 text-right font-medium">GST</th>
                <th className="px-3 py-2.5 text-right font-medium">MOQ / Reorder</th>
                <th className="px-3 py-2.5 text-left font-medium">Status</th>
                {canEdit && <th className="px-3 py-2.5 text-right font-medium">Edit</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2 font-mono">
                    <div className="font-semibold text-slate-900">{p.sku}</div>
                    <div className="text-[10px] text-slate-400">{p.barcode}</div>
                  </td>
                  <td className="px-3 py-2">
                    <div className="font-medium text-slate-900">{p.name}</div>
                    <div className="text-[11px] text-slate-500">{p.brand}</div>
                  </td>
                  <td className="px-3 py-2 text-slate-700">{p.categoryName}</td>
                  <td className="px-3 py-2 font-mono text-slate-600">
                    {p.hsnCode} · {p.uom}
                  </td>
                  <td className="px-3 py-2 text-slate-600">
                    {p.size || '—'} / {p.pattern || '—'}
                  </td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums text-slate-900">
                    {formatINR(p.standardPurchasePrice)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{p.gstRate}%</td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-600">
                    {p.moq} / <strong className="text-slate-800">{p.reorderLevel}</strong>
                  </td>
                  <td className="px-3 py-2"><StatusTag status={p.status} /></td>
                  {canEdit && (
                    <td className="px-3 py-2 text-right">
                      <button type="button" onClick={() => openEdit(p)} className="p-1 text-slate-500 hover:text-blue-600">
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Product Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleSave} className="bg-white rounded-lg max-w-2xl w-full p-5 max-h-[88vh] overflow-y-auto space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <h3 className="text-sm font-semibold text-slate-900">
                {editing ? `Edit SKU · ${editing.sku}` : 'Add New Product SKU'}
              </h3>
              <button type="button" onClick={() => setShowModal(false)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">SKU Code *</label>
                <input required type="text" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-200 rounded font-mono" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">EAN / Barcode *</label>
                <input required type="text" value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-200 rounded font-mono" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Brand *</label>
                <input required type="text" value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-200 rounded" />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Product Name *</label>
                <input required type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-200 rounded" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Category *</label>
                <select
                  value={form.categoryId}
                  onChange={(e) => {
                    const c = data.categories.find((x) => x.id === e.target.value);
                    setForm({ ...form, categoryId: e.target.value, categoryName: c?.name || form.categoryName });
                  }}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white"
                >
                  {data.categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">HSN Code *</label>
                <input required type="text" value={form.hsnCode} onChange={(e) => setForm({ ...form, hsnCode: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-200 rounded font-mono" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">UOM *</label>
                <input required type="text" value={form.uom} onChange={(e) => setForm({ ...form, uom: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-200 rounded" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Size / Pattern</label>
                <div className="flex gap-1.5">
                  <input type="text" value={form.size} onChange={(e) => setForm({ ...form, size: e.target.value })} placeholder="Size" className="w-1/2 px-2 py-1.5 border border-slate-200 rounded" />
                  <input type="text" value={form.pattern} onChange={(e) => setForm({ ...form, pattern: e.target.value })} placeholder="Pattern" className="w-1/2 px-2 py-1.5 border border-slate-200 rounded" />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Std Purchase Price (₹) *</label>
                <input required type="number" min={0} step="0.01" value={form.standardPurchasePrice} onChange={(e) => setForm({ ...form, standardPurchasePrice: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-200 rounded tabular-nums" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">GST Slab *</label>
                <select value={form.gstRate} onChange={(e) => setForm({ ...form, gstRate: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white">
                  {[0, 5, 12, 18, 28].map((r) => <option key={r} value={r}>{r}%</option>)}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">MOQ / Reorder Level *</label>
                <div className="flex gap-1.5">
                  <input required type="number" min={1} value={form.moq} onChange={(e) => setForm({ ...form, moq: Number(e.target.value) })} title="MOQ" className="w-1/2 px-2 py-1.5 border border-slate-200 rounded tabular-nums" />
                  <input required type="number" min={0} value={form.reorderLevel} onChange={(e) => setForm({ ...form, reorderLevel: Number(e.target.value) })} title="Reorder Level" className="w-1/2 px-2 py-1.5 border border-slate-200 rounded tabular-nums" />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setShowModal(false)} className="px-3 py-1.5 bg-slate-100 rounded-md">Cancel</button>
              <button type="submit" disabled={busy} className="px-4 py-1.5 font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md">Save SKU</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
