import React, { useEffect, useMemo, useState } from 'react';
import { Copy, Layers, Plus, Trash2, X } from 'lucide-react';
import { Category, ItemType, Product } from '../types';
import { CategoryChildrenMap, CategoryMap } from '../utils/categories';
import { genId, todayISO } from '../utils/storage';
import { AmountInput } from './AmountInput';
import { SubcategoryHoverDropdown } from './SubcategoryHoverDropdown';

interface BulkProductRow {
  rowId: string;
  name: string;
  sku: string;
  categoryId: string;
  subCategoryId: string;
  type: ItemType;
  costPrice: number;
  sellPrice: number;
  stock: number;
  lowStockThreshold: number;
  color: string;
}

interface BulkAddProductsModalProps {
  open: boolean;
  ownerUnlocked: boolean;
  categories: Category[];
  mainCategories: Category[];
  categoryMap: CategoryMap;
  childrenMap: CategoryChildrenMap;
  supplierNames: string[];
  existingSkus: string[];
  onClose: () => void;
  onSaveBulk: (products: Product[]) => void;
}

function makeEmptyRow(
  categoryId: string,
  subCategoryId: string,
  type: ItemType
): BulkProductRow {
  return {
    rowId: genId('br'),
    name: '',
    sku: '',
    categoryId,
    subCategoryId,
    type,
    costPrice: 0,
    sellPrice: 0,
    stock: 0,
    lowStockThreshold: 3,
    color: '',
  };
}

function generateUniqueSku(usedSkus: Set<string>): string {
  for (let i = 0; i < 50; i++) {
    const candidate = `PRD-${Math.floor(1000 + Math.random() * 9000)}`;
    if (!usedSkus.has(candidate.toLowerCase())) {
      usedSkus.add(candidate.toLowerCase());
      return candidate;
    }
  }
  const fallback = `PRD-${Date.now().toString().slice(-6)}`;
  usedSkus.add(fallback.toLowerCase());
  return fallback;
}

export const BulkAddProductsModal: React.FC<BulkAddProductsModalProps> = ({
  open,
  ownerUnlocked,
  categories,
  mainCategories,
  categoryMap,
  childrenMap,
  supplierNames,
  existingSkus,
  onClose,
  onSaveBulk,
}) => {
  const defaultRoot = mainCategories[0] || categories[0];

  const [defCategoryId, setDefCategoryId] = useState(defaultRoot?.id ?? '');
  const [defSubCategoryId, setDefSubCategoryId] = useState('');
  const [defType, setDefType] = useState<ItemType>(defaultRoot?.type ?? 'Retail Product');
  const [arrivalDate, setArrivalDate] = useState(todayISO());
  const [supplier, setSupplier] = useState('');
  const [rows, setRows] = useState<BulkProductRow[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    const first = mainCategories[0] || categories[0];
    const catId = first?.id ?? '';
    const type: ItemType = first?.type ?? 'Retail Product';
    setDefCategoryId(catId);
    setDefSubCategoryId('');
    setDefType(type);
    setArrivalDate(todayISO());
    setSupplier('');
    setError('');
    setRows([makeEmptyRow(catId, '', type), makeEmptyRow(catId, '', type)]);
  }, [open, mainCategories, categories]);

  const validRows = useMemo(() => rows.filter((r) => r.name.trim().length > 0), [rows]);

  if (!open) return null;

  const updateRow = <K extends keyof BulkProductRow>(
    rowId: string,
    field: K,
    value: BulkProductRow[K]
  ) => {
    setError('');
    setRows((prev) => prev.map((r) => (r.rowId === rowId ? { ...r, [field]: value } : r)));
  };

  const handleRowCategoryChange = (rowId: string, catId: string) => {
    const found = mainCategories.find((c) => c.id === catId);
    setRows((prev) =>
      prev.map((r) =>
        r.rowId === rowId
          ? {
              ...r,
              categoryId: catId,
              subCategoryId: '',
              type: found?.type ?? r.type,
            }
          : r
      )
    );
  };

  const handleAddRows = (count: number) => {
    setRows((prev) => [
      ...prev,
      ...Array.from({ length: count }).map(() =>
        makeEmptyRow(defCategoryId, defSubCategoryId, defType)
      ),
    ]);
  };

  const handleDuplicateRow = (source: BulkProductRow) => {
    setRows((prev) => {
      const idx = prev.findIndex((r) => r.rowId === source.rowId);
      const copy: BulkProductRow = {
        ...source,
        rowId: genId('br'),
        sku: '',
      };
      if (idx < 0) return [...prev, copy];
      const next = [...prev];
      next.splice(idx + 1, 0, copy);
      return next;
    });
  };

  const handleRemoveRow = (rowId: string) => {
    setRows((prev) => (prev.length <= 1 ? prev : prev.filter((r) => r.rowId !== rowId)));
  };

  const handleApplyDefaultsToAll = () => {
    setRows((prev) =>
      prev.map((r) => ({
        ...r,
        categoryId: defCategoryId,
        subCategoryId: defSubCategoryId,
        type: defType,
      }))
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (validRows.length === 0) {
      setError('Enter a name for at least one product before saving.');
      return;
    }

    const usedSkus = new Set(existingSkus.map((s) => s.toLowerCase()));
    const finalDate = arrivalDate || todayISO();
    const finalSupplier = ownerUnlocked ? supplier.trim() : '';

    const created: Product[] = validRows.map((r) => {
      const rawSku = r.sku.trim();
      const sku = rawSku || generateUniqueSku(usedSkus);
      if (rawSku) usedSkus.add(rawSku.toLowerCase());
      return {
        id: genId('p'),
        sku,
        name: r.name.trim(),
        categoryId: r.categoryId,
        subCategoryId: r.subCategoryId.trim() || undefined,
        type: r.type,
        costPrice: ownerUnlocked ? Math.max(0, Number(r.costPrice || 0)) : 0,
        sellPrice: Math.max(0, Number(r.sellPrice || 0)),
        stock: Math.max(0, Math.round(Number(r.stock || 0))),
        lowStockThreshold: Math.max(0, Math.round(Number(r.lowStockThreshold || 0))),
        supplier: finalSupplier,
        arrivalDate: finalDate,
        color: r.color || undefined,
      };
    });

    onSaveBulk(created);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-5xl bg-white border border-slate-200 rounded-2xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
              <Layers className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 leading-tight">
                Add Multiple Products
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Pick a default category/subcategory or customize each product row independently.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
            aria-label="Close bulk add modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="p-5 sm:p-6 space-y-5 overflow-y-auto flex-1">
            {/* Shared Defaults Bar */}
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-800">
                  Default Category, Subcategory &amp; Arrival Info
                </div>
                <button
                  type="button"
                  onClick={handleApplyDefaultsToAll}
                  className="px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md transition-colors"
                >
                  Apply Category &amp; Subcategory to All Rows
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Default Category
                  </label>
                  <select
                    value={defCategoryId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setDefCategoryId(id);
                      setDefSubCategoryId('');
                      const found = mainCategories.find((c) => c.id === id);
                      if (found) setDefType(found.type);
                    }}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    {mainCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.type})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Default Subcategory <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <SubcategoryHoverDropdown
                    rootCategoryId={defCategoryId}
                    value={defSubCategoryId}
                    categoryMap={categoryMap}
                    childrenMap={childrenMap}
                    onChange={setDefSubCategoryId}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Date Arrived
                  </label>
                  <input
                    type="date"
                    value={arrivalDate}
                    onChange={(e) => setArrivalDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                {ownerUnlocked ? (
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Supplier (Optional)
                    </label>
                    <input
                      type="text"
                      list="bulk-product-suppliers"
                      value={supplier}
                      onChange={(e) => setSupplier(e.target.value)}
                      placeholder="Write or pick supplier"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                    />
                    <datalist id="bulk-product-suppliers">
                      {supplierNames.map((n) => (
                        <option key={n} value={n} />
                      ))}
                    </datalist>
                  </div>
                ) : (
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Default Type
                    </label>
                    <select
                      value={defType}
                      onChange={(e) => setDefType(e.target.value as ItemType)}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                    >
                      <option value="Retail Product">Retail Product</option>
                      <option value="Repair Part">Repair Part</option>
                    </select>
                  </div>
                )}
              </div>
            </div>

            {/* Product Rows */}
            <div className="space-y-3">
              {rows.map((row, idx) => (
                <div
                  key={row.rowId}
                  className="p-4 bg-white border border-slate-200 rounded-xl space-y-3 hover:border-slate-300 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-slate-100 text-slate-700 text-xs font-mono font-semibold tabular-nums">
                        {idx + 1}
                      </span>
                      <span className="text-xs font-semibold text-slate-700">
                        {row.name.trim() || `Product Row #${idx + 1}`}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleDuplicateRow(row)}
                        title="Duplicate row (keeps category, subcategory & prices)"
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors"
                      >
                        <Copy className="w-3 h-3" />
                        Duplicate
                      </button>
                      <button
                        type="button"
                        disabled={rows.length <= 1}
                        onClick={() => handleRemoveRow(row.rowId)}
                        title="Remove row"
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-35 rounded-md transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Row 1: Name, SKU, Category, Subcategory */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
                    <div className="lg:col-span-4">
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Product / Part Name *
                      </label>
                      <input
                        type="text"
                        value={row.name}
                        onChange={(e) => updateRow(row.rowId, 'name', e.target.value)}
                        placeholder="e.g., iPhone 14 Pro OLED"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div className="lg:col-span-2">
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        SKU Code
                      </label>
                      <input
                        type="text"
                        value={row.sku}
                        onChange={(e) => updateRow(row.rowId, 'sku', e.target.value)}
                        placeholder="Auto"
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div className="lg:col-span-3">
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Category
                      </label>
                      <select
                        value={row.categoryId}
                        onChange={(e) => handleRowCategoryChange(row.rowId, e.target.value)}
                        className="w-full px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                      >
                        {mainCategories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="lg:col-span-3">
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Subcategory <span className="text-slate-400 font-normal">(Optional)</span>
                      </label>
                      <SubcategoryHoverDropdown
                        rootCategoryId={row.categoryId}
                        value={row.subCategoryId}
                        categoryMap={categoryMap}
                        childrenMap={childrenMap}
                        onChange={(subId) => updateRow(row.rowId, 'subCategoryId', subId)}
                      />
                    </div>
                  </div>

                  {/* Row 2: Type, CP (owner), SP, Stock, Low Alert, Color */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-12 gap-3 items-end">
                    <div className={ownerUnlocked ? 'lg:col-span-2' : 'lg:col-span-3'}>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Item Type
                      </label>
                      <select
                        value={row.type}
                        onChange={(e) => updateRow(row.rowId, 'type', e.target.value as ItemType)}
                        className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                      >
                        <option value="Retail Product">Retail Product</option>
                        <option value="Repair Part">Repair Part</option>
                      </select>
                    </div>
                    {ownerUnlocked && (
                      <div className="lg:col-span-2">
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Cost Price (Rs.)
                        </label>
                        <AmountInput
                          value={row.costPrice}
                          onValueChange={(val) => updateRow(row.rowId, 'costPrice', val)}
                          placeholder="0"
                          className="w-full px-2.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                    )}
                    <div className={ownerUnlocked ? 'lg:col-span-2' : 'lg:col-span-3'}>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Selling Price (Rs.)
                      </label>
                      <AmountInput
                        value={row.sellPrice}
                        onValueChange={(val) => updateRow(row.rowId, 'sellPrice', val)}
                        placeholder="0"
                        className="w-full px-2.5 py-2 text-sm font-mono font-semibold border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div className="lg:col-span-2">
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Stock Qty
                      </label>
                      <AmountInput
                        allowDecimal={false}
                        value={row.stock}
                        onValueChange={(val) => updateRow(row.rowId, 'stock', val)}
                        placeholder="0"
                        className="w-full px-2.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div className="lg:col-span-2">
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Low Alert At
                      </label>
                      <AmountInput
                        allowDecimal={false}
                        value={row.lowStockThreshold}
                        onValueChange={(val) => updateRow(row.rowId, 'lowStockThreshold', val)}
                        placeholder="3"
                        className="w-full px-2.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div className="lg:col-span-2">
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Color (Optional)
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          value={row.color || '#2563eb'}
                          onChange={(e) => updateRow(row.rowId, 'color', e.target.value)}
                          aria-label={`Color for row ${idx + 1}`}
                          className="w-9 h-9 p-0.5 bg-white border border-slate-300 rounded-lg cursor-pointer shrink-0"
                        />
                        {row.color ? (
                          <button
                            type="button"
                            onClick={() => updateRow(row.rowId, 'color', '')}
                            className="px-2 py-1.5 text-[11px] font-mono text-slate-600 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-md truncate"
                            title="Clear color"
                          >
                            {row.color} ×
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">None</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleAddRows(1)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Another Row
                </button>
                <button
                  type="button"
                  onClick={() => handleAddRows(5)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors"
                >
                  + Add 5 Rows
                </button>
              </div>
            </div>

            {error && (
              <p className="text-xs text-red-600 font-medium">{error}</p>
            )}
          </div>

          {/* Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50/80">
            <div className="text-xs text-slate-600 tabular-nums">
              <strong className="text-slate-900">{validRows.length}</strong>{' '}
              {validRows.length === 1 ? 'product' : 'products'} ready to add
              {rows.length > validRows.length && (
                <span className="text-slate-400">
                  {' '}
                  · {rows.length - validRows.length} blank {rows.length - validRows.length === 1 ? 'row' : 'rows'} skipped
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={validRows.length === 0}
                className="px-5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-45 disabled:cursor-not-allowed rounded-lg transition-colors"
              >
                Add {validRows.length} {validRows.length === 1 ? 'Product' : 'Products'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
