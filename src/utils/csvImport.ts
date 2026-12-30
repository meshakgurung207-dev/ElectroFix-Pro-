import { Category, ItemType, Product } from '../types';
import { buildCategoryMap, getCategoryPath } from './categories';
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

const SPLIT_PATH_REGEX = /\s*(?:>|\/|\u203a)\s*/;

function splitPathSegments(raw: string): string[] {
  return raw
    .split(SPLIT_PATH_REGEX)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Detects ordered multi-level subcategory columns such as:
 * "Subcategory 1", "Subcategory 2", "Sub-Subcategory", "Subcategory Level 3", etc.
 */
function detectSubLevelColumns(headerRow: string[]): number[] {
  const normalized = headerRow.map(normalizeHeader);
  const found: { order: number; idx: number }[] = [];

  normalized.forEach((h, idx) => {
    const m = h.match(/^(?:sub[\s-]*category|subcat|sub)(?:[\s-]*level)?[\s-]*(\d+)$/);
    if (m) {
      found.push({ order: Number(m[1]), idx });
      return;
    }
    if (h === 'sub-subcategory' || h === 'sub subcategory' || h === 'subsubcategory') {
      found.push({ order: 2, idx });
    }
  });

  return found
    .sort((a, b) => a.order - b.order)
    .map((entry) => entry.idx);
}

function detectFullPathColumn(headerRow: string[]): number {
  const normalized = headerRow.map(normalizeHeader);
  const aliases = ['full path', 'full hierarchy path', 'hierarchy path', 'category path', 'path'];
  for (const a of aliases) {
    const idx = normalized.indexOf(a);
    if (idx !== -1) return idx;
  }
  return -1;
}

/**
 * Strips any leading segments that already match the target category trail
 * so importing an exported "Displays & LCD › iPhone › OLED" CSV into
 * target "Displays & LCD" never duplicates the parent name.
 */
function stripTargetPrefix(segments: string[], targetTrailNames: string[]): string[] {
  if (targetTrailNames.length === 0 || segments.length === 0) return segments;
  const targetLower = targetTrailNames.map((n) => n.trim().toLowerCase());
  const segLower = segments.map((s) => s.trim().toLowerCase());

  // Full prefix match (e.g. target = ["Displays & LCD", "iPhone"], csv = ["Displays & LCD", "iPhone", "OLED"])
  if (
    segLower.length >= targetLower.length &&
    targetLower.every((name, i) => segLower[i] === name)
  ) {
    return segments.slice(targetLower.length);
  }
  // Single match on the immediate target leaf (e.g. target = ["Displays & LCD", "iPhone"], csv = ["iPhone", "OLED"])
  if (segLower[0] === targetLower[targetLower.length - 1]) {
    return segments.slice(1);
  }
  return segments;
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
  status: 'new' | 'update' | 'category' | 'skip' | 'error';
  message?: string;
  product?: Product;
  rawName: string;
  rawSku: string;
  rawCategory: string;
  rawSubCategory: string;
  resolvedPathLabel: string;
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
  categoryOnlyCount: number;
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
  targetCategoryId?: string;
  duplicatePolicy: DuplicatePolicy;
  createMissingCategories: boolean;
  ownerUnlocked: boolean;
}): BuildImportPlanResult {
  const {
    csvRows,
    existingProducts,
    existingCategories,
    defaultCategoryId,
    targetCategoryId,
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
      categoryOnlyCount: 0,
      errorCount: 0,
      skipCount: 0,
    };
  }

  const headerRow = csvRows[0];
  const colMap = detectCsvColumns(headerRow);
  const subLevelCols = detectSubLevelColumns(headerRow);
  const fullPathCol = detectFullPathColumn(headerRow);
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
  const existingCatMap = buildCategoryMap(existingCategories);
  const defaultCat =
    existingCategories.find((c) => c.id === defaultCategoryId) || existingCategories[0];

  const targetCat = targetCategoryId ? existingCatMap[targetCategoryId] : undefined;
  const targetTrail = targetCat ? getCategoryPath(targetCat.id, existingCatMap) : [];
  const targetTrailNames = targetTrail.map((c) => c.name);
  const targetRoot = targetTrail[0];

  const findMainCatByName = (name: string): Category | undefined => {
    const clean = name.trim().toLowerCase();
    if (!clean) return undefined;
    return workingCats.find(
      (c) => !c.parentId && c.name.trim().toLowerCase() === clean
    );
  };

  const ensureChildPath = (
    startParent: Category,
    rootType: ItemType,
    parts: string[]
  ): { deepestId: string; createdAny: boolean; matchedNames: string[] } => {
    let parentId = startParent.id;
    let deepestId = startParent.id;
    let createdAny = false;
    const matchedNames: string[] = [];

    for (const part of parts) {
      const partLower = part.toLowerCase();
      const match = workingCats.find(
        (c) => c.parentId === parentId && c.name.trim().toLowerCase() === partLower
      );
      if (match) {
        deepestId = match.id;
        parentId = match.id;
        matchedNames.push(match.name);
      } else if (createMissingCategories && ownerUnlocked) {
        const created: Category = {
          id: genId('cat'),
          name: part,
          type: rootType,
          parentId,
        };
        workingCats.push(created);
        newCategories.push(created);
        deepestId = created.id;
        parentId = created.id;
        createdAny = true;
        matchedNames.push(created.name);
      } else {
        // Cannot create; stop at deepest matched ancestor
        break;
      }
    }
    return { deepestId, createdAny, matchedNames };
  };

  const read = (row: string[], key: CsvColumnKey): string => {
    const idx = colMap[key];
    return idx === undefined ? '' : (row[idx] ?? '').trim();
  };

  const rows: ParsedImportRow[] = [];
  const newProducts: Product[] = [];
  const updatedProducts: Product[] = [];
  let categoryOnlyCount = 0;
  let errorCount = 0;
  let skipCount = 0;

  dataRows.forEach((rawRow, idx) => {
    const rowNumber = idx + 2;
    const rawName = read(rawRow, 'name');
    const rawSku = read(rawRow, 'sku');
    const rawCategory = read(rawRow, 'category');
    const rawSubCategory = read(rawRow, 'subCategory');
    const rawFullPath = fullPathCol >= 0 ? (rawRow[fullPathCol] ?? '').trim() : '';
    const rawType = read(rawRow, 'type');
    const rawStockStr = read(rawRow, 'stock');
    const rawThresholdStr = read(rawRow, 'lowStockThreshold');
    const rawCostStr = read(rawRow, 'costPrice');
    const rawSellStr = read(rawRow, 'sellPrice');
    const rawSupplier = read(rawRow, 'supplier');
    const rawDate = read(rawRow, 'arrivalDate');
    const rawColor = read(rawRow, 'color');

    // Collect full nested path from Full Path, Category, Subcategory, and/or Subcategory 1..N columns
    let pathSegments: string[] = [];
    if (rawFullPath) {
      pathSegments = splitPathSegments(rawFullPath);
    } else {
      const catParts = rawCategory ? splitPathSegments(rawCategory) : [];
      const levelParts = subLevelCols
        .map((cIdx) => (rawRow[cIdx] ?? '').trim())
        .flatMap((val) => (val ? splitPathSegments(val) : []));
      const subParts = rawSubCategory ? splitPathSegments(rawSubCategory) : [];

      if (levelParts.length > 0) {
        // Prefer explicit Subcategory 1..N columns so we never duplicate combined "Subcategory"
        pathSegments = [...catParts, ...levelParts];
      } else {
        pathSegments = [...catParts, ...subParts];
      }
    }

    const stock = Math.floor(parseNumber(rawStockStr, 0));
    const lowStockThreshold = Math.floor(parseNumber(rawThresholdStr, 2));
    const costPrice = parseNumber(rawCostStr, 0);
    const sellPrice = parseNumber(rawSellStr, 0);

    // Resolve category & arbitrarily deep nested subcategory path
    let resolvedRoot: Category | undefined;
    let resolvedSubId: string | undefined;
    let resolvedPathLabel = '';
    let createdCatAny = false;

    if (targetCat && targetRoot) {
      resolvedRoot = targetRoot;
      const relativeSegments = stripTargetPrefix(pathSegments, targetTrailNames);
      const res = ensureChildPath(targetCat, targetRoot.type, relativeSegments);
      resolvedSubId = res.deepestId !== targetRoot.id ? res.deepestId : undefined;
      createdCatAny = res.createdAny;
      resolvedPathLabel = [...targetTrailNames, ...res.matchedNames].join(' › ');
    } else if (pathSegments.length > 0) {
      const rootName = pathSegments[0];
      const subSegments = pathSegments.slice(1);
      resolvedRoot = findMainCatByName(rootName);
      if (!resolvedRoot && createMissingCategories && ownerUnlocked) {
        const catType = normalizeItemType(rawType, defaultCat?.type ?? 'Retail Product');
        const created: Category = {
          id: genId('cat'),
          name: rootName,
          type: catType,
        };
        workingCats.push(created);
        newCategories.push(created);
        resolvedRoot = created;
        createdCatAny = true;
      }
      if (!resolvedRoot) {
        resolvedRoot = defaultCat;
      }
      if (resolvedRoot) {
        if (subSegments.length > 0) {
          const res = ensureChildPath(resolvedRoot, resolvedRoot.type, subSegments);
          resolvedSubId = res.deepestId !== resolvedRoot.id ? res.deepestId : undefined;
          createdCatAny = createdCatAny || res.createdAny;
          resolvedPathLabel = [resolvedRoot.name, ...res.matchedNames].join(' › ');
        } else {
          resolvedPathLabel = resolvedRoot.name;
        }
      }
    } else {
      resolvedRoot = defaultCat;
      resolvedPathLabel = resolvedRoot?.name || 'Uncategorized';
    }

    const combinedSubDisplay =
      resolvedPathLabel && resolvedRoot && resolvedPathLabel !== resolvedRoot.name
        ? resolvedPathLabel.replace(`${resolvedRoot.name} › `, '')
        : pathSegments.slice(1).join(' › ');

    const resolvedType = normalizeItemType(
      rawType,
      resolvedRoot?.type ?? 'Retail Product'
    );

    // Handle category-only rows (e.g. empty subcategories exported from a category tree CSV)
    if (!rawName && !rawSku && pathSegments.length > 0) {
      if (createdCatAny) {
        categoryOnlyCount++;
        rows.push({
          rowNumber,
          status: 'category',
          message: 'Created nested category / subcategory (no product)',
          rawName: '(Category only)',
          rawSku: '',
          rawCategory: resolvedRoot?.name || pathSegments[0],
          rawSubCategory: combinedSubDisplay,
          resolvedPathLabel: resolvedPathLabel || pathSegments.join(' › '),
          rawType: resolvedType,
          rawStock: 0,
          rawSellPrice: 0,
          rawCostPrice: 0,
        });
      } else {
        skipCount++;
        rows.push({
          rowNumber,
          status: 'skip',
          message: 'Category already exists (no product)',
          rawName: '(Category only)',
          rawSku: '',
          rawCategory: resolvedRoot?.name || pathSegments[0],
          rawSubCategory: combinedSubDisplay,
          resolvedPathLabel: resolvedPathLabel || pathSegments.join(' › '),
          rawType: resolvedType,
          rawStock: 0,
          rawSellPrice: 0,
          rawCostPrice: 0,
        });
      }
      return;
    }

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
        resolvedPathLabel,
        rawType,
        rawStock: stock,
        rawSellPrice: sellPrice,
        rawCostPrice: costPrice,
      });
      return;
    }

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
        rawSubCategory: combinedSubDisplay,
        resolvedPathLabel,
        rawType: resolvedType,
        rawStock: stock,
        rawSellPrice: sellPrice,
        rawCostPrice: costPrice,
      });
      return;
    }

    if (existingMatch && duplicatePolicy === 'update') {
      const hasCategoryInput = Boolean(targetCat) || pathSegments.length > 0;
      const updated: Product = {
        ...existingMatch,
        name: rawName,
        categoryId: hasCategoryInput
          ? (resolvedRoot?.id ?? existingMatch.categoryId)
          : existingMatch.categoryId,
        subCategoryId: hasCategoryInput
          ? (resolvedSubId ?? (pathSegments.length > 1 ? existingMatch.subCategoryId : undefined))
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
        rawSubCategory: combinedSubDisplay,
        resolvedPathLabel,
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
      rawSubCategory: combinedSubDisplay,
      resolvedPathLabel,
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
    categoryOnlyCount,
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
        ['ACC-CASE15', 'iPhone 15 Silicone Case Black', 'Cases & Tempered Glass', 'iPhone › iPhone 15 Series', 'Retail Product', 12, 3, 280, 650, 'New Road Tech Supply', today, '#0f172a'],
        ['', 'iPhone 13 OLED Display', 'Displays & LCD', 'iPhone › iPhone 13 Series › OLED', 'Repair Part', 2, 2, 9500, 14500, 'Kathmandu Mobile Parts Hub', today, ''],
      ]
    : [
        ['ACC-CASE15', 'iPhone 15 Silicone Case Black', 'Cases & Tempered Glass', 'iPhone › iPhone 15 Series', 'Retail Product', 12, 3, 650, today, '#0f172a'],
        ['', 'iPhone 13 OLED Display', 'Displays & LCD', 'iPhone › iPhone 13 Series › OLED', 'Repair Part', 2, 2, 14500, today, ''],
      ];

  downloadCSV('electrofix_inventory_template.csv', headers, sampleRows);
}

export type ImportFileKind = 'products' | 'categories';

/**
 * Auto-detects whether an uploaded CSV is a Category/Subcategory tree export
 * or a Product inventory CSV.
 */
export function detectImportFileKind(headerRow: string[]): ImportFileKind {
  const normalized = headerRow.map(normalizeHeader);
  const hasProductName = normalized.some((h) =>
    ['product name', 'item name', 'product', 'item', 'title'].includes(h)
  );
  const hasSku = normalized.some((h) =>
    ['sku', 'sku code', 'barcode', 'item code', 'product code'].includes(h)
  );
  const hasFullPath = normalized.some((h) =>
    ['full path', 'full hierarchy path', 'hierarchy path', 'category path', 'path'].includes(h)
  );
  const hasLevel = normalized.some((h) => ['level', 'depth', 'depth level'].includes(h));

  if (!hasProductName && !hasSku && (hasFullPath || hasLevel)) {
    return 'categories';
  }
  return 'products';
}

export interface ParsedCategoryImportRow {
  rowNumber: number;
  status: 'new' | 'skip' | 'error';
  message?: string;
  fullPath: string;
  type: ItemType;
  depth: number;
}

export interface CategoryTreeImportResult {
  rows: ParsedCategoryImportRow[];
  newCategories: Category[];
  skipCount: number;
  errorCount: number;
}

/**
 * Imports arbitrarily deep nested categories & subcategories (subcategories of subcategories)
 * from a CSV containing a Full Path column OR Category + Subcategory columns.
 */
export function buildCategoryTreeImportPlan(opts: {
  csvRows: string[][];
  existingCategories: Category[];
  targetCategoryId?: string;
}): CategoryTreeImportResult {
  const { csvRows, existingCategories, targetCategoryId } = opts;
  if (csvRows.length < 2) {
    return { rows: [], newCategories: [], skipCount: 0, errorCount: 0 };
  }

  const headers = csvRows[0].map(normalizeHeader);
  const findCol = (aliases: string[]) => {
    for (const a of aliases) {
      const idx = headers.indexOf(a);
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const fullPathIdx = findCol(['full path', 'full hierarchy path', 'hierarchy path', 'category path', 'path']);
  const catIdx = findCol(['category', 'category name', 'main category', 'name', 'category / subcategory name']);
  const subIdx = findCol(['subcategory', 'sub category', 'sub-category', 'subcat']);
  const parentPathIdx = findCol(['parent path', 'parent']);
  const typeIdx = findCol(['type', 'item type']);
  const subLevelCols = detectSubLevelColumns(csvRows[0]);

  const workingCats: Category[] = [...existingCategories];
  const existingCatMap = buildCategoryMap(existingCategories);
  const targetCat = targetCategoryId ? existingCatMap[targetCategoryId] : undefined;
  const targetTrail = targetCat ? getCategoryPath(targetCat.id, existingCatMap) : [];
  const targetTrailNames = targetTrail.map((c) => c.name);
  const targetRoot = targetTrail[0];

  const newCategories: Category[] = [];
  const rows: ParsedCategoryImportRow[] = [];
  let skipCount = 0;
  let errorCount = 0;

  csvRows.slice(1).forEach((rawRow, idx) => {
    const rowNumber = idx + 2;
    const rawFullPath = fullPathIdx >= 0 ? (rawRow[fullPathIdx] ?? '').trim() : '';
    const rawCat = catIdx >= 0 ? (rawRow[catIdx] ?? '').trim() : '';
    const rawSub = subIdx >= 0 ? (rawRow[subIdx] ?? '').trim() : '';
    const rawParent = parentPathIdx >= 0 ? (rawRow[parentPathIdx] ?? '').trim() : '';
    const rawType = typeIdx >= 0 ? (rawRow[typeIdx] ?? '').trim() : '';
    const resolvedType = normalizeItemType(rawType, targetRoot?.type ?? 'Retail Product');

    let combined = rawFullPath;
    if (!combined && rawParent && rawCat) {
      combined = `${rawParent} › ${rawCat}`;
    } else if (!combined && subLevelCols.length > 0) {
      const levels = subLevelCols
        .map((cIdx) => (rawRow[cIdx] ?? '').trim())
        .filter(Boolean);
      combined = [rawCat, ...levels].filter(Boolean).join(' › ');
    } else if (!combined && rawCat && rawSub) {
      combined = `${rawCat} › ${rawSub}`;
    } else if (!combined && rawCat) {
      combined = rawCat;
    }

    let parts = splitPathSegments(combined);

    if (parts.length === 0) {
      errorCount++;
      rows.push({
        rowNumber,
        status: 'error',
        message: 'Missing category path',
        fullPath: '(empty)',
        type: resolvedType,
        depth: 0,
      });
      return;
    }

    if (targetCat && targetRoot) {
      parts = stripTargetPrefix(parts, targetTrailNames);
      let parentId: string = targetCat.id;
      let createdAny = false;
      const rootType: ItemType = targetRoot.type;

      parts.forEach((part) => {
        const partLower = part.toLowerCase();
        const match = workingCats.find(
          (c) => c.parentId === parentId && c.name.trim().toLowerCase() === partLower
        );
        if (match) {
          parentId = match.id;
        } else {
          const created: Category = {
            id: genId('cat'),
            name: part,
            type: rootType,
            parentId,
          };
          workingCats.push(created);
          newCategories.push(created);
          parentId = created.id;
          createdAny = true;
        }
      });

      const formattedPath = [...targetTrailNames, ...parts].join(' › ');
      if (createdAny) {
        rows.push({
          rowNumber,
          status: 'new',
          message: `Added under ${targetCat.name}`,
          fullPath: formattedPath,
          type: rootType,
          depth: targetTrailNames.length + parts.length - 1,
        });
      } else {
        skipCount++;
        rows.push({
          rowNumber,
          status: 'skip',
          message: 'Already exists',
          fullPath: formattedPath,
          type: rootType,
          depth: Math.max(0, targetTrailNames.length + parts.length - 1),
        });
      }
      return;
    }

    let parentId: string | undefined;
    let createdAny = false;
    let rootType: ItemType = resolvedType;

    parts.forEach((part, depthIdx) => {
      const partLower = part.toLowerCase();
      const match = workingCats.find(
        (c) =>
          (parentId ? c.parentId === parentId : !c.parentId) &&
          c.name.trim().toLowerCase() === partLower
      );
      if (match) {
        parentId = match.id;
        if (depthIdx === 0) rootType = match.type;
      } else {
        const created: Category = {
          id: genId('cat'),
          name: part,
          type: depthIdx === 0 ? resolvedType : rootType,
          ...(parentId ? { parentId } : {}),
        };
        workingCats.push(created);
        newCategories.push(created);
        parentId = created.id;
        createdAny = true;
      }
    });

    const formattedPath = parts.join(' › ');
    if (createdAny) {
      rows.push({
        rowNumber,
        status: 'new',
        message: parts.length > 1 ? `Level ${parts.length} subcategory` : 'Root category',
        fullPath: formattedPath,
        type: rootType,
        depth: parts.length - 1,
      });
    } else {
      skipCount++;
      rows.push({
        rowNumber,
        status: 'skip',
        message: 'Already exists',
        fullPath: formattedPath,
        type: rootType,
        depth: parts.length - 1,
      });
    }
  });

  return { rows, newCategories, skipCount, errorCount };
}

export function downloadCategoryImportTemplate(): void {
  const headers = ['Level', 'Category / Subcategory Name', 'Parent Path', 'Full Path', 'Type'];
  const sampleRows = [
    ['Level 1', 'Displays & LCD', '', 'Displays & LCD', 'Repair Part'],
    ['Level 2', 'iPhone', 'Displays & LCD', 'Displays & LCD › iPhone', 'Repair Part'],
    ['Level 3', 'iPhone 13 Series', 'Displays & LCD › iPhone', 'Displays & LCD › iPhone › iPhone 13 Series', 'Repair Part'],
    ['Level 4', 'OLED Assembly', 'Displays & LCD › iPhone › iPhone 13 Series', 'Displays & LCD › iPhone › iPhone 13 Series › OLED Assembly', 'Repair Part'],
  ];
  downloadCSV('electrofix_categories_template.csv', headers, sampleRows);
}
