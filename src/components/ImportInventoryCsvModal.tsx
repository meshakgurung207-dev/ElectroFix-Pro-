import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Upload, X } from 'lucide-react';
import { AppData, Category, Product } from '../types';
import {
  DuplicatePolicy,
  buildInventoryImportPlan,
  downloadInventoryImportTemplate,
  parseCSV,
} from '../utils/csvImport';
import { formatNPR } from '../utils/storage';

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
  const [duplicatePolicy, setDuplicatePolicy] = useState<DuplicatePolicy>('skip');
  const [createMissingCategories, setCreateMissingCategories] = useState(ownerUnlocked);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFileName('');
    setCsvRows([]);
    setParseError('');
    setDefaultCategoryId(mainCategories[0]?.id || data.categories[0]?.id || '');
    setDuplicatePolicy('skip');
    setCreateMissingCategories(ownerUnlocked);
  }, [open, ownerUnlocked, mainCategories, data.categories]);

  const plan = useMemo(() => {
    if (csvRows.length < 2) return null;
    return buildInventoryImportPlan({
      csvRows,
      existingProducts: data.products,
      existingCategories: data.categories,
      defaultCategoryId,
      duplicatePolicy,
      createMissingCategories,
      ownerUnlocked,
    });
  }, [
    csvRows,
    data.products,
    data.categories,
    defaultCategoryId,
    duplicatePolicy,
    createMissingCategories,
    ownerUnlocked,
  ]);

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
          setParseError('CSV file must include a header row and at least one product row.');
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

  const totalActionable = (plan?.newProducts.length ?? 0) + (plan?.updatedProducts.length ?? 0);

  const handleConfirmImport = () => {
    if (!plan || totalActionable === 0) return;
    onImport(plan.newProducts, plan.updatedProducts, plan.newCategories);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Import Products from CSV"
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-base font-bold text-slate-900">Import Products from CSV</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Upload a CSV file exported from Excel, Google Sheets, or this app. Blank SKUs are auto-generated.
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
          {/* Template + Upload */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600">
              Accepted columns: SKU, Product Name *, Category, Subcategory, Type, Stock, Low Threshold, {ownerUnlocked ? 'Cost Price, ' : ''}Sell Price{ownerUnlocked ? ', Supplier' : ''}, Date Arrived, Color
            </span>
            <button
              type="button"
              onClick={() => downloadInventoryImportTemplate(ownerUnlocked)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Download Sample Template
            </button>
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
                  {csvRows.length - 1} data rows found · Click to replace file
                </div>
              </div>
            ) : (
              <div>
                <div className="text-sm font-semibold text-slate-800">
                  Click to choose a CSV file or drag and drop it here
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Supports UTF-8 CSV files with headers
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

          {/* Options */}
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
                Automatically create missing categories &amp; subcategories found in the CSV
              </span>
            </label>
          )}

          {/* Preview Table */}
          {plan && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {plan.newProducts.length} new
                </span>
                {plan.updatedProducts.length > 0 && (
                  <span className="px-2.5 py-1 rounded-md bg-blue-50 border border-blue-200 text-blue-800 font-semibold">
                    {plan.updatedProducts.length} updates
                  </span>
                )}
                {plan.skipCount > 0 && (
                  <span className="px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 text-slate-700 font-medium">
                    {plan.skipCount} skipped
                  </span>
                )}
                {plan.errorCount > 0 && (
                  <span className="px-2.5 py-1 rounded-md bg-red-50 border border-red-200 text-red-700 font-semibold">
                    {plan.errorCount} errors
                  </span>
                )}
                {plan.newCategories.length > 0 && (
                  <span className="px-2.5 py-1 rounded-md bg-amber-50 border border-amber-200 text-amber-800 font-medium">
                    +{plan.newCategories.length} new categories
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
                        <th className="px-3 py-2 font-medium">Category</th>
                        <th className="px-3 py-2 font-medium text-right">Stock</th>
                        <th className="px-3 py-2 font-medium text-right">Sell Price</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {plan.rows.slice(0, 60).map((r) => (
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
                                  : r.status === 'skip'
                                  ? 'text-slate-600'
                                  : 'text-red-700'
                              }`}
                            >
                              {r.status === 'new'
                                ? 'New'
                                : r.status === 'update'
                                ? 'Update'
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
                            {r.rawCategory}
                            {r.rawSubCategory ? ` › ${r.rawSubCategory}` : ''}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">
                            {r.rawStock}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                            {formatNPR(r.rawSellPrice)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {plan.rows.length > 60 && (
                  <div className="px-3 py-2 text-[11px] text-slate-500 bg-slate-50 border-t border-slate-200 text-center">
                    Showing first 60 of {plan.rows.length} rows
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
            disabled={!plan || totalActionable === 0}
            onClick={handleConfirmImport}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-45 disabled:cursor-not-allowed rounded-lg transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            Import {totalActionable} {totalActionable === 1 ? 'Product' : 'Products'}
          </button>
        </div>
      </div>
    </div>
  );
};
