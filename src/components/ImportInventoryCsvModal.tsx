import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Upload, X } from 'lucide-react';
import { AppData, Category, Product } from '../types';
import {
  DuplicatePolicy,
  buildCategoryTreeImportPlan,
  buildInventoryImportPlan,
  detectImportFileKind,
  downloadCategoryImportTemplate,
  downloadInventoryImportTemplate,
  parseCSV,
} from '../utils/csvImport';
import { formatNPR } from '../utils/storage';
import { buildCategoryMap, buildChildrenMap } from '../utils/categories';
import { SubcategoryHoverDropdown } from './SubcategoryHoverDropdown';

interface ImportInventoryCsvModalProps {
  open: boolean;
  data: AppData;
  ownerUnlocked: boolean;
  mainCategories: Category[];
  onClose: () => void;
  onImport: (
    newProducts: Product[],
    updatedProducts: Product[],
    newCategories: Category[]
  ) => void;
}

export const ImportInventoryCsvModal: React.FC<ImportInventoryCsvModalProps> = ({
  open,
  data,
  ownerUnlocked,
  mainCategories,
  onClose,
  onImport,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [csvRows, setCsvRows] = useState<string[][]>([]);
  const [parseError, setParseError] = useState('');
  const [defaultCategoryId, setDefaultCategoryId] = useState('');
  const [targetCategoryId, setTargetCategoryId] = useState('');
  const [targetSubCategoryId, setTargetSubCategoryId] = useState('');
  const [duplicatePolicy, setDuplicatePolicy] = useState<DuplicatePolicy>('skip');
  const [createMissingCategories, setCreateMissingCategories] = useState(ownerUnlocked);
  const [dragging, setDragging] = useState(false);

  const categoryMap = useMemo(() => buildCategoryMap(data.categories), [data.categories]);
  const childrenMap = useMemo(() => buildChildrenMap(data.categories), [data.categories]);
  const effectiveTargetCategoryId = targetSubCategoryId || targetCategoryId || undefined;
  const targetCatHasChildren =
    Boolean(targetCategoryId) && (childrenMap[targetCategoryId]?.length ?? 0) > 0;

  useEffect(() => {
    if (!open) return;
    setFileName('');
    setCsvRows([]);
    setParseError('');
    setDefaultCategoryId(mainCategories[0]?.id || data.categories[0]?.id || '');
    setTargetCategoryId('');
    setTargetSubCategoryId('');
    setDuplicatePolicy('skip');
    setCreateMissingCategories(ownerUnlocked);
  }, [open, ownerUnlocked, mainCategories, data.categories]);

  const fileKind = useMemo(() => {
    if (csvRows.length < 1) return 'products' as const;
    return detectImportFileKind(csvRows[0]);
  }, [csvRows]);

  const productPlan = useMemo(() => {
    if (csvRows.length < 2 || fileKind !== 'products') return null;
    return buildInventoryImportPlan({
      csvRows,
      existingProducts: data.products,
      existingCategories: data.categories,
      defaultCategoryId,
      targetCategoryId: effectiveTargetCategoryId,
      duplicatePolicy,
      createMissingCategories,
      ownerUnlocked,
    });
  }, [
    csvRows,
    fileKind,
    data.products,
    data.categories,
    defaultCategoryId,
    effectiveTargetCategoryId,
    duplicatePolicy,
    createMissingCategories,
    ownerUnlocked,
  ]);

  const categoryPlan = useMemo(() => {
    if (csvRows.length < 2 || fileKind !== 'categories') return null;
    return buildCategoryTreeImportPlan({
      csvRows,
      existingCategories: data.categories,
      targetCategoryId: effectiveTargetCategoryId,
    });
  }, [csvRows, fileKind, data.categories, effectiveTargetCategoryId]);

  if (!open) return null;

  const loadFile = (file: File) => {
    setParseError('');
    if (!file.name.toLowerCase().endsWith('.csv') && file.type !== 'text/csv') {
      setParseError('Please select a valid .csv file.');
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => setParseError('Could not read the selected file.');
    reader.onload = () => {
      try {
        const text = String(reader.result || '');
        const rows = parseCSV(text);
        if (rows.length < 2) {
          setParseError('CSV file must include a header row and at least one data row.');
          setCsvRows([]);
          return;
        }
        setFileName(file.name);
        setCsvRows(rows);
      } catch {
        setParseError('Failed to parse CSV file. Verify the file formatting.');
      }
    };
    reader.readAsText(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) loadFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) loadFile(file);
  };

  const productActionableCount =
    (productPlan?.newProducts.length ?? 0) + (productPlan?.updatedProducts.length ?? 0);
  const categoryActionableCount =
    fileKind === 'categories'
      ? categoryPlan?.newCategories.length ?? 0
      : productPlan?.newCategories.length ?? 0;

  const totalActionable =
    fileKind === 'categories'
      ? categoryPlan?.newCategories.length ?? 0
      : productActionableCount + (productPlan?.categoryOnlyCount ?? 0);

  const handleConfirmImport = () => {
    if (fileKind === 'categories') {
      if (!categoryPlan || categoryPlan.newCategories.length === 0) return;
      onImport([], [], categoryPlan.newCategories);
      onClose();
      return;
    }
    if (!productPlan || (productActionableCount === 0 && categoryActionableCount === 0)) return;
    onImport(productPlan.newProducts, productPlan.updatedProducts, productPlan.newCategories);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Import CSV into Inventory & Stock"
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-base font-bold text-slate-900">Import CSV (Products or Categories)</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Supports product CSVs (including nested subcategories like <span className="font-mono">A › B › C</span>) and exported Categories &amp; Subcategories tree CSVs.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import dialog"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5 overflow-y-auto flex-1 min-h-0">
          {/* Templates */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600">
              Auto-detects whether your CSV contains products or nested categories/subcategories
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => downloadInventoryImportTemplate(ownerUnlocked)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Products Template
              </button>
              <button
                type="button"
                onClick={downloadCategoryImportTemplate}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Categories Template
              </button>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={handleFileChange}
          />

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors ${
              dragging
                ? 'border-blue-500 bg-blue-50/70'
                : 'border-slate-300 bg-slate-50/70 hover:border-blue-400 hover:bg-blue-50/30'
            }`}
          >
            <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center mx-auto mb-2.5 text-blue-700 shadow-xs">
              {fileName ? (
                <FileSpreadsheet className="w-5 h-5" />
              ) : (
                <Upload className="w-5 h-5" />
              )}
            </div>
            {fileName ? (
              <div>
                <div className="text-sm font-semibold text-slate-900">{fileName}</div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Detected:{' '}
                  <strong className="text-slate-700">
                    {fileKind === 'categories' ? 'Categories & Subcategories Tree' : 'Product Inventory'}
                  </strong>{' '}
                  · {csvRows.length - 1} rows · Click to replace file
                </div>
              </div>
            ) : (
              <div>
                <div className="text-sm font-semibold text-slate-800">
                  Click to choose a CSV file or drag and drop it here
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Supports UTF-8 CSV files exported from Inventory &amp; Stock, Excel, or Google Sheets
                </div>
              </div>
            )}
          </div>

          {parseError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {parseError}
            </div>
          )}

          {/* Optional Target Category & Nested Subcategory Scope */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
            <div>
              <div className="text-xs font-semibold text-slate-800">
                Import Into Category &amp; Subcategory (Optional)
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Leave on <strong>Auto from CSV</strong> to follow paths inside the file, or pick a category (e.g., Displays &amp; LCD) to import the entire hierarchy and its nested subcategories inside it.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Target Category
                </label>
                <select
                  value={targetCategoryId}
                  onChange={(e) => {
                    setTargetCategoryId(e.target.value);
                    setTargetSubCategoryId('');
                  }}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
                >
                  <option value="">Auto from CSV (Keep CSV hierarchy)</option>
                  {mainCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.type})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Target Subcategory
                </label>
                {targetCatHasChildren ? (
                  <SubcategoryHoverDropdown
                    rootCategoryId={targetCategoryId}
                    value={targetSubCategoryId}
                    onChange={setTargetSubCategoryId}
                    categoryMap={categoryMap}
                    childrenMap={childrenMap}
                  />
                ) : (
                  <div className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white/70 text-slate-400">
                    {targetCategoryId ? 'No Subcategories' : 'Select a category first'}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Product-specific options */}
          {fileKind === 'products' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    When SKU already exists
                  </label>
                  <select
                    value={duplicatePolicy}
                    onChange={(e) => setDuplicatePolicy(e.target.value as DuplicatePolicy)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
                  >
                    <option value="skip">Skip duplicate products (Safest)</option>
                    <option value="update">Update existing product details</option>
                    <option value="new_sku">Import as new with auto-generated SKU</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Fallback Category (if blank / unmatched)
                  </label>
                  <select
                    value={defaultCategoryId}
                    onChange={(e) => setDefaultCategoryId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
                  >
                    {mainCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.type})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {ownerUnlocked && (
                <label className="flex items-center gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createMissingCategories}
                    onChange={(e) => setCreateMissingCategories(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <span className="text-xs text-slate-700">
                    Automatically create missing categories &amp; nested subcategories found in the CSV
                  </span>
                </label>
              )}
            </>
          )}

          {/* Category Tree Import notice if non-owner tries importing pure categories */}
          {fileKind === 'categories' && !ownerUnlocked && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              Creating new categories &amp; subcategories requires Admin access.
            </div>
          )}

          {/* Category Tree Preview */}
          {categoryPlan && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {categoryPlan.newCategories.length} new categories / subcategories
                </span>
                {categoryPlan.skipCount > 0 && (
                  <span className="px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 text-slate-700 font-medium">
                    {categoryPlan.skipCount} already exist
                  </span>
                )}
                {categoryPlan.errorCount > 0 && (
                  <span className="px-2.5 py-1 rounded-md bg-red-50 border border-red-200 text-red-700 font-semibold">
                    {categoryPlan.errorCount} errors
                  </span>
                )}
              </div>
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto max-h-64 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                      <tr>
                        <th className="px-3 py-2 font-medium w-12">Row</th>
                        <th className="px-3 py-2 font-medium">Status</th>
                        <th className="px-3 py-2 font-medium">Level</th>
                        <th className="px-3 py-2 font-medium">Full Hierarchy Path</th>
                        <th className="px-3 py-2 font-medium">Type</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {categoryPlan.rows.slice(0, 80).map((r) => (
                        <tr key={r.rowNumber} className={r.status === 'skip' ? 'opacity-65' : ''}>
                          <td className="px-3 py-2 font-mono text-slate-400">{r.rowNumber}</td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <span
                              className={`text-[11px] font-semibold ${
                                r.status === 'new'
                                  ? 'text-emerald-700'
                                  : r.status === 'skip'
                                  ? 'text-slate-600'
                                  : 'text-red-700'
                              }`}
                            >
                              {r.status === 'new' ? 'New' : r.status === 'skip' ? 'Exists' : 'Error'}
                            </span>
                            {r.message && <div className="text-[10px] text-slate-500">{r.message}</div>}
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap">
                            Level {r.depth + 1}
                          </td>
                          <td className="px-3 py-2 font-medium text-slate-900">{r.fullPath}</td>
                          <td className="px-3 py-2 text-slate-600 whitespace-nowrap">{r.type}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* Product Preview Table */}
          {productPlan && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {productPlan.newProducts.length} new
                </span>
                {productPlan.updatedProducts.length > 0 && (
                  <span className="px-2.5 py-1 rounded-md bg-blue-50 border border-blue-200 text-blue-800 font-semibold">
                    {productPlan.updatedProducts.length} updates
                  </span>
                )}
                {productPlan.skipCount > 0 && (
                  <span className="px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 text-slate-700 font-medium">
                    {productPlan.skipCount} skipped
                  </span>
                )}
                {productPlan.errorCount > 0 && (
                  <span className="px-2.5 py-1 rounded-md bg-red-50 border border-red-200 text-red-700 font-semibold">
                    {productPlan.errorCount} errors
                  </span>
                )}
                {productPlan.newCategories.length > 0 && (
                  <span className="px-2.5 py-1 rounded-md bg-amber-50 border border-amber-200 text-amber-800 font-medium">
                    +{productPlan.newCategories.length} new categories / subcategories
                  </span>
                )}
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto max-h-64 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                      <tr>
                        <th className="px-3 py-2 font-medium w-12">Row</th>
                        <th className="px-3 py-2 font-medium">Status</th>
                        <th className="px-3 py-2 font-medium">SKU</th>
                        <th className="px-3 py-2 font-medium">Product Name</th>
                        <th className="px-3 py-2 font-medium">Category &amp; Subcategories</th>
                        <th className="px-3 py-2 font-medium text-right">Stock</th>
                        <th className="px-3 py-2 font-medium text-right">Sell Price</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {productPlan.rows.slice(0, 60).map((r) => (
                        <tr
                          key={r.rowNumber}
                          className={r.status === 'error' ? 'bg-red-50/50' : r.status === 'skip' ? 'opacity-65' : ''}
                        >
                          <td className="px-3 py-2 font-mono text-slate-400">{r.rowNumber}</td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <span
                              className={`text-[11px] font-semibold ${
                                r.status === 'new'
                                  ? 'text-emerald-700'
                                  : r.status === 'update'
                                  ? 'text-blue-700'
                                  : r.status === 'category'
                                  ? 'text-amber-700'
                                  : r.status === 'skip'
                                  ? 'text-slate-600'
                                  : 'text-red-700'
                              }`}
                            >
                              {r.status === 'new'
                                ? 'New'
                                : r.status === 'update'
                                ? 'Update'
                                : r.status === 'category'
                                ? 'Category'
                                : r.status === 'skip'
                                ? 'Skip'
                                : 'Error'}
                            </span>
                            {r.message && (
                              <div className="text-[10px] text-slate-500">{r.message}</div>
                            )}
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap">
                            {r.rawSku || '—'}
                          </td>
                          <td className="px-3 py-2 font-medium text-slate-900">
                            {r.rawName}
                          </td>
                          <td className="px-3 py-2 text-slate-600 whitespace-nowrap">
                            {r.resolvedPathLabel || `${r.rawCategory}${r.rawSubCategory ? ` › ${r.rawSubCategory}` : ''}`}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">
                            {r.status === 'category' ? '—' : r.rawStock}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                            {r.status === 'category' ? '—' : formatNPR(r.rawSellPrice)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {productPlan.rows.length > 60 && (
                  <div className="px-3 py-2 text-[11px] text-slate-500 bg-slate-50 border-t border-slate-200 text-center">
                    Showing first 60 of {productPlan.rows.length} rows
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={
              totalActionable === 0 || (fileKind === 'categories' && !ownerUnlocked)
            }
            onClick={handleConfirmImport}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-45 disabled:cursor-not-allowed rounded-lg transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            {fileKind === 'categories'
              ? `Import ${totalActionable} ${totalActionable === 1 ? 'Category' : 'Categories'}`
              : productActionableCount > 0
              ? `Import ${productActionableCount} ${productActionableCount === 1 ? 'Product' : 'Products'}${
                  categoryActionableCount > 0 ? ` + ${categoryActionableCount} Categories` : ''
                }`
              : `Import ${categoryActionableCount} ${categoryActionableCount === 1 ? 'Category' : 'Categories'}`}
          </button>
        </div>
      </div>
    </div>
  );
};
