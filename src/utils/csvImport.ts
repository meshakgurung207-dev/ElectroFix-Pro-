import { Category, ItemType, Product } from '../types';
import { downloadCSV, genId, todayISO } from './storage';

/**
 * RFC-4180 compliant CSV parser handling UTF-8 BOM, quoted commas,
 * escaped double quotes (""), and CRLF / LF line endings.
 */
export function parseCSV(text: string): string[][] {
  const input = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const next = input[i + 1];

    if (inQuotes) {
      if (ch === '"') {
        if (next === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      if (next === '\n') i++;
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  // Push last row if non-empty
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  // Filter out completely blank trailing lines
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

export type CsvColumnKey =
  | 'sku'
  | 'name'
  | 'category'
  | 'subCategory'
  | 'type'
  | 'stock'
  | 'lowStockThreshold'
  | 'costPrice'
  | 'sellPrice'
  | 'supplier'
  | 'arrivalDate'
  | 'color';

const HEADER_ALIASES: Record<CsvColumnKey, string[]> = {
  sku: ['sku', 'sku code', 'code', 'barcode', 'item code', 'product code'],
  name: ['product name', 'name', 'item name', 'item', 'product', 'title'],
  category: ['category', 'main category', 'cat'],
  subCategory: ['subcategory', 'sub category', 'sub-category', 'subcat', 'sub'],
  type: ['type', 'item type', 'product type', 'kind'],
  stock: ['stock', 'qty', 'quantity', 'stock qty', 'units', 'count'],
  lowStockThreshold: [
    'low threshold',
    'low stock threshold',
    'min stock',
    'low alert',
    'low alert at',
    'reorder level',
    'threshold',
  ],
  costPrice: ['cost price (npr)', 'cost price', 'cost', 'cp', 'buying price', 'purchase price'],
  sellPrice: [
    'sell price (npr)',
    'sell price',
    'selling price',
    'price',
    'sp',
    'mrp',
    'rate',
    'unit price',
  ],
  supplier: ['supplier', 'vendor', 'distributor'],
  arrivalDate: ['date arrived', 'arrival date', 'date', 'arrived'],
  color: ['color', 'hex color', 'colour', 'swatch'],
};

function normalizeHeader(h: string): string {
  return h.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function detectCsvColumns(headerRow: string[]): Partial<Record<CsvColumnKey, number>> {
  const map: Partial<Record<CsvColumnKey, number>> = {};
  const normalizedHeaders = headerRow.map(normalizeHeader);

  (Object.keys(HEADER_ALIASES) as CsvColumnKey[]).forEach((key) => {
    const aliases = HEADER_ALIASES[key];
    for (const alias of aliases) {
      const idx = normalizedHeaders.indexOf(alias);
      if (idx !== -1) {
        map[key] = idx;
        break;
      }
    }
  });

  return map;
}

function parseNumber(raw: string | undefined, fallback = 0): number {
  if (!raw) return fallback;
  const cleaned = raw.replace(/rs\.?|npr|,|\s/gi, '');
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function normalizeItemType(raw: string | undefined, fallback: ItemType): ItemType {
  if (!raw) return fallback;
  const lower = raw.trim().toLowerCase();
  if (lower.includes('part') || lower.includes('repair') || lower.includes('spare')) {
    return 'Repair Part';
  }
  if (lower.includes('retail') || lower.includes('product') || lower.includes('accessory')) {
    return 'Retail Product';
  }
  return fallback;
}

function normalizeDate(raw: string | undefined): string {
  if (!raw) return todayISO();
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return todayISO();
}

function normalizeHex(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return `#${cleaned
      .split('')
      .map((c) => c + c)
      .join('')
      .toLowerCase()}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toLowerCase()}`;
  }
  return undefined;
}

export type DuplicatePolicy = 'skip' | 'update' | 'new_sku';

export interface ParsedImportRow {
  rowNumber: number;
  status: 'new' | 'update' | 'skip' | 'error';
  message?: string;
  product?: Product;
  rawName: string;
  rawSku: string;
  rawCategory: string;
  rawSubCategory: string;
  rawType: string;
  rawStock: number;
  rawSellPrice: number;
  rawCostPrice: number;
}

export interface BuildImportPlanResult {
  rows: ParsedImportRow[];
  newProducts: Product[];
  updatedProducts: Product[];
  newCategories: Category[];
  errorCount: number;
  skipCount: number;
}

function makeUniqueSku(usedSkus: Set<string>): string {
  let candidate = '';
  for (let attempt = 0; attempt < 100; attempt++) {
    candidate = `PRD-${Math.floor(1000 + Math.random() * 9000)}`;
    if (!usedSkus.has(candidate.toLowerCase())) break;
  }
  if (usedSkus.has(candidate.toLowerCase())) {
    candidate = `PRD-${Date.now().toString(36).slice(-5).toUpperCase()}`;
  }
  usedSkus.add(candidate.toLowerCase());
  return candidate;
}

export function buildInventoryImportPlan(opts: {
  csvRows: string[][];
  existingProducts: Product[];
  existingCategories: Category[];
  defaultCategoryId: string;
  duplicatePolicy: DuplicatePolicy;
  createMissingCategories: boolean;
  ownerUnlocked: boolean;
}): BuildImportPlanResult {
  const {
    csvRows,
    existingProducts,
    existingCategories,
    defaultCategoryId,
    duplicatePolicy,
    createMissingCategories,
    ownerUnlocked,
  } = opts;

  if (csvRows.length < 2) {
    return {
      rows: [],
      newProducts: [],
      updatedProducts: [],
      newCategories: [],
      errorCount: 0,
      skipCount: 0,
    };
  }

  const colMap = detectCsvColumns(csvRows[0]);
  const dataRows = csvRows.slice(1);

  const existingBySku = new Map<string, Product>();
  const usedSkus = new Set<string>();
  for (const p of existingProducts) {
    const key = p.sku.trim().toLowerCase();
    if (key) {
      existingBySku.set(key, p);
      usedSkus.add(key);
    }
  }

  // Working category list (includes newly created categories within this import)
  const workingCats: Category[] = [...existingCategories];
  const newCategories: Category[] = [];
  const defaultCat =
    existingCategories.find((c) => c.id === defaultCategoryId) || existingCategories[0];

  const findMainCatByName = (name: string): Category | undefined => {
    const clean = name.trim().toLowerCase();
    if (!clean) return undefined;
    return workingCats.find(
      (c) => !c.parentId && c.name.trim().toLowerCase() === clean
    );
  };

  const findOrCreateSubPath = (
    rootCat: Category,
    rawSubPath: string
  ): string | undefined => {
    const trimmed = rawSubPath.trim();
    if (!trimmed) return undefined;
    // Support nested paths exported with " > " or "/"
    const parts = trimmed
      .split(/\s*(?:>|\/|\u203a)\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return undefined;

    let parentId = rootCat.id;
    let lastFoundId: string | undefined;

    for (const part of parts) {
      const partLower = part.toLowerCase();
      const match = workingCats.find(
        (c) => c.parentId === parentId && c.name.trim().toLowerCase() === partLower
      );
      if (match) {
        lastFoundId = match.id;
        parentId = match.id;
      } else if (createMissingCategories && ownerUnlocked) {
        const created: Category = {
          id: genId('cat'),
          name: part,
          type: rootCat.type,
          parentId,
        };
        workingCats.push(created);
        newCategories.push(created);
        lastFoundId = created.id;
        parentId = created.id;
      } else {
        // Cannot create; stop at deepest matched ancestor
        return lastFoundId;
      }
    }
    return lastFoundId;
  };

  const read = (row: string[], key: CsvColumnKey): string => {
    const idx = colMap[key];
    return idx === undefined ? '' : (row[idx] ?? '').trim();
  };

  const rows: ParsedImportRow[] = [];
  const newProducts: Product[] = [];
  const updatedProducts: Product[] = [];
  let errorCount = 0;
  let skipCount = 0;

  dataRows.forEach((rawRow, idx) => {
    const rowNumber = idx + 2;
    const rawName = read(rawRow, 'name');
    const rawSku = read(rawRow, 'sku');
    const rawCategory = read(rawRow, 'category');
    const rawSubCategory = read(rawRow, 'subCategory');
    const rawType = read(rawRow, 'type');
    const rawStockStr = read(rawRow, 'stock');
    const rawThresholdStr = read(rawRow, 'lowStockThreshold');
    const rawCostStr = read(rawRow, 'costPrice');
    const rawSellStr = read(rawRow, 'sellPrice');
    const rawSupplier = read(rawRow, 'supplier');
    const rawDate = read(rawRow, 'arrivalDate');
    const rawColor = read(rawRow, 'color');

    const stock = Math.floor(parseNumber(rawStockStr, 0));
    const lowStockThreshold = Math.floor(parseNumber(rawThresholdStr, 2));
    const costPrice = parseNumber(rawCostStr, 0);
    const sellPrice = parseNumber(rawSellStr, 0);

    if (!rawName) {
      errorCount++;
      rows.push({
        rowNumber,
        status: 'error',
        message: 'Missing Product Name',
        rawName: '(empty)',
        rawSku,
        rawCategory,
        rawSubCategory,
        rawType,
        rawStock: stock,
        rawSellPrice: sellPrice,
        rawCostPrice: costPrice,
      });
      return;
    }

    // Resolve category
    let resolvedRoot = findMainCatByName(rawCategory);
    if (!resolvedRoot && rawCategory && createMissingCategories && ownerUnlocked) {
      const catType = normalizeItemType(rawType, defaultCat?.type ?? 'Retail Product');
      const created: Category = {
        id: genId('cat'),
        name: rawCategory,
        type: catType,
      };
      workingCats.push(created);
      newCategories.push(created);
      resolvedRoot = created;
    }
    if (!resolvedRoot) {
      resolvedRoot = defaultCat;
    }

    const resolvedSubId = resolvedRoot
      ? findOrCreateSubPath(resolvedRoot, rawSubCategory)
      : undefined;

    const resolvedType = normalizeItemType(
      rawType,
      resolvedRoot?.type ?? 'Retail Product'
    );

    const existingMatch = rawSku ? existingBySku.get(rawSku.toLowerCase()) : undefined;

    if (existingMatch && duplicatePolicy === 'skip') {
      skipCount++;
      rows.push({
        rowNumber,
        status: 'skip',
        message: `SKU "${existingMatch.sku}" already exists`,
        rawName,
        rawSku: existingMatch.sku,
        rawCategory: resolvedRoot?.name || '',
        rawSubCategory,
        rawType: resolvedType,
        rawStock: stock,
        rawSellPrice: sellPrice,
        rawCostPrice: costPrice,
      });
      return;
    }

    if (existingMatch && duplicatePolicy === 'update') {
      const updated: Product = {
        ...existingMatch,
        name: rawName,
        categoryId: rawCategory ? (resolvedRoot?.id ?? existingMatch.categoryId) : existingMatch.categoryId,
        subCategoryId: rawSubCategory
          ? (resolvedSubId ?? existingMatch.subCategoryId)
          : existingMatch.subCategoryId,
        type: rawType ? resolvedType : existingMatch.type,
        stock: rawStockStr !== '' ? stock : existingMatch.stock,
        lowStockThreshold: rawThresholdStr !== '' ? lowStockThreshold : existingMatch.lowStockThreshold,
        costPrice: ownerUnlocked && rawCostStr !== '' ? costPrice : existingMatch.costPrice,
        sellPrice: rawSellStr !== '' ? sellPrice : existingMatch.sellPrice,
        supplier: ownerUnlocked && rawSupplier ? rawSupplier : existingMatch.supplier,
        arrivalDate: rawDate ? normalizeDate(rawDate) : existingMatch.arrivalDate,
        color: rawColor ? (normalizeHex(rawColor) ?? existingMatch.color) : existingMatch.color,
      };
      // Keep map in sync if same SKU appears twice in the CSV
      existingBySku.set(existingMatch.sku.toLowerCase(), updated);
      const prevIdx = updatedProducts.findIndex((p) => p.id === updated.id);
      if (prevIdx >= 0) updatedProducts[prevIdx] = updated;
      else updatedProducts.push(updated);

      rows.push({
        rowNumber,
        status: 'update',
        message: `Updates existing SKU "${existingMatch.sku}"`,
        product: updated,
        rawName,
        rawSku: updated.sku,
        rawCategory: resolvedRoot?.name || '',
        rawSubCategory,
        rawType: updated.type,
        rawStock: updated.stock,
        rawSellPrice: updated.sellPrice,
        rawCostPrice: updated.costPrice,
      });
      return;
    }

    // New product
    let finalSku = rawSku;
    let noteMsg: string | undefined;
    if (!finalSku) {
      finalSku = makeUniqueSku(usedSkus);
      noteMsg = 'Auto-generated SKU';
    } else if (usedSkus.has(finalSku.toLowerCase())) {
      finalSku = makeUniqueSku(usedSkus);
      noteMsg = `Duplicate SKU "${rawSku}" → ${finalSku}`;
    } else {
      usedSkus.add(finalSku.toLowerCase());
    }

    const hexColor = normalizeHex(rawColor);
    const product: Product = {
      id: genId('p'),
      sku: finalSku,
      name: rawName,
      categoryId: resolvedRoot?.id ?? '',
      ...(resolvedSubId ? { subCategoryId: resolvedSubId } : {}),
      type: resolvedType,
      costPrice: ownerUnlocked ? costPrice : 0,
      sellPrice,
      stock,
      lowStockThreshold,
      supplier: ownerUnlocked ? rawSupplier : '',
      arrivalDate: normalizeDate(rawDate),
      ...(hexColor ? { color: hexColor } : {}),
    };
    newProducts.push(product);
    existingBySku.set(finalSku.toLowerCase(), product);

    rows.push({
      rowNumber,
      status: 'new',
      message: noteMsg,
      product,
      rawName,
      rawSku: finalSku,
      rawCategory: resolvedRoot?.name || 'Uncategorized',
      rawSubCategory,
      rawType: resolvedType,
      rawStock: stock,
      rawSellPrice: sellPrice,
      rawCostPrice: product.costPrice,
    });
  });

  return {
    rows,
    newProducts,
    updatedProducts,
    newCategories,
    errorCount,
    skipCount,
  };
}

export function downloadInventoryImportTemplate(ownerUnlocked: boolean): void {
  const headers = ownerUnlocked
    ? [
        'SKU',
        'Product Name',
        'Category',
        'Subcategory',
        'Type',
        'Stock',
        'Low Threshold',
        'Cost Price (NPR)',
        'Sell Price (NPR)',
        'Supplier',
        'Date Arrived',
        'Color',
      ]
    : [
        'SKU',
        'Product Name',
        'Category',
        'Subcategory',
        'Type',
        'Stock',
        'Low Threshold',
        'Sell Price (NPR)',
        'Date Arrived',
        'Color',
      ];

  const today = todayISO();
  const sampleRows = ownerUnlocked
    ? [
        ['ACC-CASE15', 'iPhone 15 Silicone Case Black', 'Cases & Tempered Glass', '', 'Retail Product', 12, 3, 280, 650, 'New Road Tech Supply', today, '#0f172a'],
        ['', 'Samsung S24 OLED Display', 'Displays & LCD', '', 'Repair Part', 2, 2, 9500, 14500, 'Kathmandu Mobile Parts Hub', today, ''],
      ]
    : [
        ['ACC-CASE15', 'iPhone 15 Silicone Case Black', 'Cases & Tempered Glass', '', 'Retail Product', 12, 3, 650, today, '#0f172a'],
        ['', 'Samsung S24 OLED Display', 'Displays & LCD', '', 'Repair Part', 2, 2, 14500, today, ''],
      ];

  downloadCSV('electrofix_inventory_template.csv', headers, sampleRows);
}
