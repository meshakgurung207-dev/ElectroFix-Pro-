import React, { useEffect, useMemo, useState } from 'react';
import { Download, FileSpreadsheet, FileText, X } from 'lucide-react';
import { AppData, Category } from '../types';
import {
  getProductCategoryDisplay,
  productMatchesCategorySubtree,
} from '../utils/categories';
import { downloadCSV, formatNPR, todayISO } from '../utils/storage';
import { downloadInventoryPdf } from '../utils/inventoryPdf';
import { SubcategoryHoverDropdown } from './SubcategoryHoverDropdown';

interface InventoryExportModalProps {
  open: boolean;
  data: AppData;
  ownerUnlocked: boolean;
  mainCategories: Category[];
  categoryMap: Record<string, Category>;
  childrenMap: Record<string, Category[]>;
  initialTypeFilter: 'All' | 'Retail Product' | 'Repair Part';
  initialCategoryFilter: string;
  initialSubCategoryFilter: string;
  onClose: () => void;
  onRecordExport: (detail: string) => void;
}

type ExportFormat = 'csv' | 'pdf';
type StockFilter = 'all' | 'in_stock' | 'low_stock' | 'out_of_stock';
type DetailMode = 'full' | 'sku_only';

export const InventoryExportModal: React.FC<InventoryExportModalProps> = ({
  open,
  data,
  ownerUnlocked,
  mainCategories,
  categoryMap,
  childrenMap,
  initialTypeFilter,
  initialCategoryFilter,
  initialSubCategoryFilter,
  onClose,
  onRecordExport,
}) => {
  const [format, setFormat] = useState<ExportFormat>('csv');
  const [typeFilter, setTypeFilter] = useState<'All' | 'Retail Product' | 'Repair Part'>('All');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [subCategoryFilter, setSubCategoryFilter] = useState<string>('All');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [detailMode, setDetailMode] = useState<DetailMode>('full');
  const [includeCostAndSupplier, setIncludeCostAndSupplier] = useState<boolean>(true);

  useEffect(() => {
    if (!open) return;
    setTypeFilter(initialTypeFilter);
    setCategoryFilter(initialCategoryFilter);
    setSubCategoryFilter(
      initialSubCategoryFilter === 'All' || initialSubCategoryFilter === 'NONE'
        ? ''
        : initialSubCategoryFilter
    );
    setStockFilter('all');
    setDetailMode('full');
    setIncludeCostAndSupplier(ownerUnlocked);
  }, [open, initialTypeFilter, initialCategoryFilter, initialSubCategoryFilter, ownerUnlocked]);

  const availableCategories = useMemo(
    () =>
      mainCategories.filter((c) => (typeFilter === 'All' ? true : c.type === typeFilter)),
    [mainCategories, typeFilter]
  );

  const selectedCatHasChildren =
    categoryFilter !== 'All' && (childrenMap[categoryFilter]?.length ?? 0) > 0;

  const matchedProducts = useMemo(() => {
    return [...data.products]
      .filter((p) => (typeFilter === 'All' ? true : p.type === typeFilter))
      .filter((p) =>
        categoryFilter === 'All'
          ? true
          : productMatchesCategorySubtree(p, categoryFilter, categoryMap, childrenMap)
      )
      .filter((p) =>
        !subCategoryFilter
          ? true
          : productMatchesCategorySubtree(p, subCategoryFilter, categoryMap, childrenMap)
      )
      .filter((p) => {
        if (stockFilter === 'in_stock') return p.stock > 0;
        if (stockFilter === 'low_stock') return p.stock <= p.lowStockThreshold;
        if (stockFilter === 'out_of_stock') return p.stock <= 0;
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [data.products, typeFilter, categoryFilter, subCategoryFilter, stockFilter, categoryMap, childrenMap]);

  const summary = useMemo(() => {
    const units = matchedProducts.reduce((s, p) => s + p.stock, 0);
    const retailValue = matchedProducts.reduce((s, p) => s + p.stock * p.sellPrice, 0);
    return { units, retailValue };
  }, [matchedProducts]);

  const filterSummary = useMemo(() => {
    const parts: string[] = [];
    parts.push(typeFilter === 'All' ? 'All Types' : typeFilter);
    if (categoryFilter === 'All') {
      parts.push('All Categories');
    } else {
      const catName = categoryMap[categoryFilter]?.name || 'Category';
      if (subCategoryFilter && categoryMap[subCategoryFilter]) {
        parts.push(`${catName} › ${categoryMap[subCategoryFilter].name}`);
      } else {
        parts.push(catName);
      }
    }
    if (stockFilter === 'in_stock') parts.push('In Stock Only');
    if (stockFilter === 'low_stock') parts.push('Low Stock Only');
    if (stockFilter === 'out_of_stock') parts.push('Out of Stock Only');
    return parts.join(' · ');
  }, [typeFilter, categoryFilter, subCategoryFilter, stockFilter, categoryMap]);

  if (!open) return null;

  const slugPart = (val: string) =>
    val
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');

  const buildFilename = (ext: ExportFormat) => {
    const parts = ['electrofix_inventory'];
    if (typeFilter === 'Retail Product') parts.push('retail');
    if (typeFilter === 'Repair Part') parts.push('repair_parts');
    if (categoryFilter !== 'All' && categoryMap[categoryFilter]) {
      parts.push(slugPart(categoryMap[categoryFilter].name));
    }
    if (stockFilter !== 'all') parts.push(stockFilter);
    if (detailMode === 'sku_only') parts.push('sku');
    parts.push(todayISO());
    return `${parts.join('_')}.${ext}`;
  };

  const handleExport = () => {
    if (matchedProducts.length === 0) return;
    const includePrivate = ownerUnlocked && includeCostAndSupplier;
    const filename = buildFilename(format);

    if (format === 'csv') {
      if (detailMode === 'sku_only') {
        const headers = ['SKU Code', 'Product Name', 'Category', 'Subcategory', 'Type', 'Stock', 'Sell Price (NPR)'];
        const rows = matchedProducts.map((p) => {
          const { rootName, subPath } = getProductCategoryDisplay(p, categoryMap);
          return [p.sku, p.name, rootName, subPath, p.type, p.stock, p.sellPrice];
        });
        downloadCSV(filename, headers, rows);
      } else {
        const headers = includePrivate
          ? ['SKU', 'Product Name', 'Category', 'Subcategory', 'Type', 'Stock', 'Low Threshold', 'Cost Price (NPR)', 'Sell Price (NPR)', 'Stock Cost Value', 'Supplier', 'Date Arrived', 'Color']
          : ['SKU', 'Product Name', 'Category', 'Subcategory', 'Type', 'Stock', 'Low Threshold', 'Sell Price (NPR)', 'Date Arrived', 'Color'];
        const rows = matchedProducts.map((p) => {
          const { rootName, subPath } = getProductCategoryDisplay(p, categoryMap);
          return includePrivate
            ? [p.sku, p.name, rootName, subPath, p.type, p.stock, p.lowStockThreshold, p.costPrice, p.sellPrice, p.stock * p.costPrice, p.supplier, p.arrivalDate, p.color || '']
            : [p.sku, p.name, rootName, subPath, p.type, p.stock, p.lowStockThreshold, p.sellPrice, p.arrivalDate, p.color || ''];
        });
        downloadCSV(filename, headers, rows);
      }
      onRecordExport(`Inventory CSV exported (${matchedProducts.length} items · ${filterSummary})`);
    } else {
      downloadInventoryPdf({
        shopName: data.settings.shopName || 'ElectroFix Pro',
        address: data.settings.address,
        phone: data.settings.phone,
        filterSummary,
        products: matchedProducts,
        categoryMap,
        includeCostAndSupplier: includePrivate,
        skuItemsOnly: detailMode === 'sku_only',
        filename,
      });
      onRecordExport(`Inventory PDF exported (${matchedProducts.length} items · ${filterSummary})`);
    }

    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Export Inventory & Stock"
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Export Inventory &amp; Stock</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Choose file format and filter which items to include
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export dialog"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto">
          {/* Format Picker */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">
              Export Format
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setFormat('csv')}
                className={`flex items-center gap-3 p-3 rounded-xl border text-left transition-colors ${
                  format === 'csv'
                    ? 'border-blue-600 bg-blue-50/70 text-blue-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <FileSpreadsheet
                  className={`w-5 h-5 shrink-0 ${format === 'csv' ? 'text-blue-700' : 'text-slate-400'}`}
                />
                <div>
                  <div className="text-sm font-semibold">CSV Spreadsheet</div>
                  <div className="text-[11px] opacity-75">Excel, Sheets &amp; Re-import</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setFormat('pdf')}
                className={`flex items-center gap-3 p-3 rounded-xl border text-left transition-colors ${
                  format === 'pdf'
                    ? 'border-blue-600 bg-blue-50/70 text-blue-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <FileText
                  className={`w-5 h-5 shrink-0 ${format === 'pdf' ? 'text-blue-700' : 'text-slate-400'}`}
                />
                <div>
                  <div className="text-sm font-semibold">PDF Document</div>
                  <div className="text-[11px] opacity-75">Printable A4 Landscape report</div>
                </div>
              </button>
            </div>
          </div>

          {/* Item Type Filter */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">
              What to Export (Item Type)
            </label>
            <div className="grid grid-cols-3 gap-2">
              {([
                ['All', 'All Items'],
                ['Retail Product', 'Retail Products'],
                ['Repair Part', 'Repair Parts'],
              ] as const).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => {
                    setTypeFilter(val);
                    if (
                      val !== 'All' &&
                      categoryFilter !== 'All' &&
                      categoryMap[categoryFilter]?.type !== val
                    ) {
                      setCategoryFilter('All');
                      setSubCategoryFilter('');
                    }
                  }}
                  className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                    typeFilter === val
                      ? 'bg-slate-900 text-white border-slate-900 font-semibold'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Category & Subcategory */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Category
              </label>
              <select
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setSubCategoryFilter('');
                }}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
              >
                <option value="All">All Categories</option>
                {availableCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Subcategory
              </label>
              {selectedCatHasChildren ? (
                <SubcategoryHoverDropdown
                  rootCategoryId={categoryFilter}
                  value={subCategoryFilter}
                  onChange={setSubCategoryFilter}
                  categoryMap={categoryMap}
                  childrenMap={childrenMap}
                />
              ) : (
                <div className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 text-slate-400">
                  {categoryFilter === 'All' ? 'All Subcategories' : 'No Subcategories'}
                </div>
              )}
            </div>
          </div>

          {/* Stock Status & Detail Level */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Stock Status
              </label>
              <select
                value={stockFilter}
                onChange={(e) => setStockFilter(e.target.value as StockFilter)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
              >
                <option value="all">All Stock Levels</option>
                <option value="in_stock">In Stock Only (&gt; 0)</option>
                <option value="low_stock">Low Stock Alerts Only</option>
                <option value="out_of_stock">Out of Stock Only (0)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Columns / Detail
              </label>
              <select
                value={detailMode}
                onChange={(e) => setDetailMode(e.target.value as DetailMode)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
              >
                <option value="full">Full Inventory Details</option>
                <option value="sku_only">SKU &amp; Items Only (Compact)</option>
              </select>
            </div>
          </div>

          {ownerUnlocked && detailMode === 'full' && (
            <label className="flex items-center gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer">
              <input
                type="checkbox"
                checked={includeCostAndSupplier}
                onChange={(e) => setIncludeCostAndSupplier(e.target.checked)}
                className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span className="text-xs text-slate-700">
                Include <strong>Cost Price (CP)</strong>, Stock Cost Value &amp; Supplier columns (Admin only)
              </span>
            </label>
          )}

          {/* Live Summary */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900">
                {matchedProducts.length}{' '}
                {matchedProducts.length === 1 ? 'product' : 'products'} will be exported
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                {summary.units} units · Retail value{' '}
                <span className="font-mono font-medium text-slate-700">
                  {formatNPR(summary.retailValue)}
                </span>
              </div>
            </div>
            <span className="text-[10px] font-mono text-slate-500 uppercase shrink-0">
              .{format}
            </span>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={matchedProducts.length === 0}
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-45 disabled:cursor-not-allowed rounded-lg transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            Download {format.toUpperCase()} ({matchedProducts.length})
          </button>
        </div>
      </div>
    </div>
  );
};
