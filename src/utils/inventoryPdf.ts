import { jsPDF } from 'jspdf';
import { Category, Product } from '../types';
import {
  flattenCategoryTree,
  getCategoryPath,
  getProductCategoryDisplay,
  getProductEffectiveCategoryId,
} from './categories';
import { formatNPR, formatShortDate, todayISO } from './storage';

function safePdfText(value: string | number | undefined | null): string {
  if (value === undefined || value === null) return '';
  return String(value)
    .replace(/\u2014|\u2013/g, '-')
    .replace(/\u00b7/g, '|')
    .replace(/\u00d7/g, 'x')
    .replace(/\u203a/g, '>')
    .replace(/\u2018|\u2019/g, "'")
    .replace(/\u201c|\u201d/g, '"')
    .replace(/[^\x20-\x7E]/g, ' ');
}

interface PdfColumn {
  header: string;
  width: number;
  align?: 'left' | 'right' | 'center';
}

export interface InventoryPdfExportOptions {
  shopName: string;
  address?: string;
  phone?: string;
  filterSummary: string;
  products: Product[];
  categoryMap: Record<string, Category>;
  includeCostAndSupplier: boolean;
  skuItemsOnly: boolean;
  groupByCategoryTree?: boolean;
  allCategories?: Category[];
  childrenMap?: Record<string, Category[]>;
  scopeRootId?: string;
  includeEmptySubcategories?: boolean;
  filename?: string;
}

/**
 * Generates a crisp A4 Landscape PDF report for the selected inventory products.
 * When groupByCategoryTree is enabled, renders products grouped under their
 * category, subcategory, and nested sub-subcategory headers in exact tree order.
 */
export function downloadInventoryPdf(opts: InventoryPdfExportOptions): string {
  const {
    shopName,
    address,
    phone,
    filterSummary,
    products,
    categoryMap,
    includeCostAndSupplier,
    skuItemsOnly,
    groupByCategoryTree = false,
    allCategories,
    childrenMap,
    scopeRootId,
    includeEmptySubcategories = false,
  } = opts;

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = 297;
  const pageH = 210;
  const marginX = 12;
  const contentW = pageW - marginX * 2; // 273mm
  const footerY = pageH - 9;
  const maxBodyY = pageH - 16;

  // Column definitions summing to 273mm
  const columns: PdfColumn[] = skuItemsOnly
    ? [
        { header: 'SKU', width: 34 },
        { header: 'Product Name', width: 96 },
        { header: 'Category / Subcategory', width: 79 },
        { header: 'Stock', width: 24, align: 'right' },
        { header: 'Sell Price', width: 40, align: 'right' },
      ]
    : includeCostAndSupplier
    ? [
        { header: 'SKU', width: 24 },
        { header: 'Product Name', width: 58 },
        { header: 'Category / Subcat', width: 47 },
        { header: 'Type', width: 25 },
        { header: 'Stock', width: 15, align: 'right' },
        { header: 'Cost (CP)', width: 23, align: 'right' },
        { header: 'Price (SP)', width: 23, align: 'right' },
        { header: 'Supplier', width: 36 },
        { header: 'Arrived', width: 22, align: 'right' },
      ]
    : [
        { header: 'SKU', width: 30 },
        { header: 'Product Name', width: 79 },
        { header: 'Category / Subcategory', width: 64 },
        { header: 'Type', width: 30 },
        { header: 'Stock', width: 18, align: 'right' },
        { header: 'Sell Price (SP)', width: 28, align: 'right' },
        { header: 'Arrived', width: 24, align: 'right' },
      ];

  const totalUnits = products.reduce((s, p) => s + p.stock, 0);
  const totalRetailVal = products.reduce((s, p) => s + p.stock * p.sellPrice, 0);
  const totalCostVal = products.reduce((s, p) => s + p.stock * p.costPrice, 0);
  const todayStr = formatShortDate(todayISO());

  const drawReportHeader = () => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text(safePdfText(shopName || 'ElectroFix Pro'), marginX, 14);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    const subLine = [address, phone].filter(Boolean).join(' | ');
    if (subLine) {
      doc.text(safePdfText(subLine), marginX, 19);
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(30, 64, 175);
    doc.text(
      skuItemsOnly ? 'SKU & ITEMS INVENTORY LIST' : 'INVENTORY & STOCK REPORT',
      pageW - marginX,
      14,
      { align: 'right' }
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`Generated: ${todayStr}`, pageW - marginX, 19, { align: 'right' });

    // Summary bar
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(marginX, 23, contentW, 11, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    doc.text(
      safePdfText(`Filter: ${filterSummary}`),
      marginX + 3,
      29.7,
      { maxWidth: 140 }
    );

    const summaryStats = includeCostAndSupplier && !skuItemsOnly
      ? `${products.length} items | ${totalUnits} units | CP Value: ${formatNPR(totalCostVal)} | SP Value: ${formatNPR(totalRetailVal)}`
      : `${products.length} items | ${totalUnits} units | Stock Value (SP): ${formatNPR(totalRetailVal)}`;

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(safePdfText(summaryStats), pageW - marginX - 3, 29.7, {
      align: 'right',
    });

    return 39;
  };

  const drawTableHeader = (y: number): number => {
    doc.setFillColor(15, 23, 42);
    doc.rect(marginX, y, contentW, 7.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);

    let x = marginX;
    for (const col of columns) {
      const tx =
        col.align === 'right'
          ? x + col.width - 2
          : col.align === 'center'
          ? x + col.width / 2
          : x + 2;
      doc.text(col.header, tx, y + 5, {
        align: col.align || 'left',
      });
      x += col.width;
    }
    return y + 7.5;
  };

  const fitCell = (value: string, maxWidthMm: number): string => {
    const clean = safePdfText(value);
    const lines = doc.splitTextToSize(clean, Math.max(8, maxWidthMm - 4)) as string[];
    if (lines.length <= 1) return clean;
    const first = lines[0];
    return first.length > 3 ? `${first.slice(0, first.length - 2)}..` : first;
  };

  let y = drawReportHeader();
  y = drawTableHeader(y);

  const rowH = 6.8;
  const groupH = 6.6;

  const ensureSpace = (needed: number) => {
    if (y + needed > maxBodyY) {
      doc.addPage('a4', 'landscape');
      y = 14;
      y = drawTableHeader(y);
    }
  };

  const drawProductRow = (p: Product, stripeIdx: number) => {
    ensureSpace(rowH);

    if (stripeIdx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(marginX, y, contentW, rowH, 'F');
    }

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.15);
    doc.line(marginX, y + rowH, marginX + contentW, y + rowH);

    const { fullPath } = getProductCategoryDisplay(p, categoryMap);
    const catText = fullPath || 'Uncategorized';
    const values = skuItemsOnly
      ? [
          p.sku,
          p.name,
          catText,
          String(p.stock),
          formatNPR(p.sellPrice),
        ]
      : includeCostAndSupplier
      ? [
          p.sku,
          p.name,
          catText,
          p.type === 'Repair Part' ? 'Repair Part' : 'Retail',
          String(p.stock),
          formatNPR(p.costPrice),
          formatNPR(p.sellPrice),
          p.supplier || '-',
          p.arrivalDate || '-',
        ]
      : [
          p.sku,
          p.name,
          catText,
          p.type === 'Repair Part' ? 'Repair Part' : 'Retail',
          String(p.stock),
          formatNPR(p.sellPrice),
          p.arrivalDate || '-',
        ];

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);

    let x = marginX;
    columns.forEach((col, cIdx) => {
      const val = values[cIdx] ?? '';
      if (col.header === 'Stock' && p.stock <= p.lowStockThreshold) {
        doc.setTextColor(185, 28, 28);
        doc.setFont('helvetica', 'bold');
      } else if (col.header === 'SKU') {
        doc.setTextColor(71, 85, 105);
        doc.setFont('courier', 'normal');
      } else if (col.header === 'Product Name') {
        doc.setTextColor(15, 23, 42);
        doc.setFont('helvetica', 'bold');
      } else {
        doc.setTextColor(51, 65, 85);
        doc.setFont('helvetica', 'normal');
      }

      const tx =
        col.align === 'right'
          ? x + col.width - 2
          : col.align === 'center'
          ? x + col.width / 2
          : x + 2;

      doc.text(fitCell(val, col.width), tx, y + 4.6, {
        align: col.align || 'left',
      });
      x += col.width;
    });

    y += rowH;
  };

  const drawGroupHeader = (label: string, depth: number, itemCount: number, unitCount: number) => {
    ensureSpace(groupH + (itemCount > 0 ? rowH : 0));
    const isRoot = depth === 0;
    if (isRoot) {
      doc.setFillColor(238, 242, 255); // soft indigo tint
    } else {
      doc.setFillColor(241, 245, 249); // soft slate tint
    }
    doc.rect(marginX, y, contentW, groupH, 'F');
    doc.setFillColor(isRoot ? 30 : 100, isRoot ? 64 : 116, isRoot ? 175 : 139);
    doc.rect(marginX, y, 1.2, groupH, 'F');

    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.line(marginX, y + groupH, marginX + contentW, y + groupH);

    const indent = depth > 0 ? `${'  '.repeat(Math.min(depth, 6))}> ` : '';
    const levelLabel = `Level ${depth + 1}`;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isRoot ? 8.2 : 7.8);
    doc.setTextColor(isRoot ? 30 : 30, isRoot ? 58 : 41, isRoot ? 138 : 59);
    doc.text(
      safePdfText(`${indent}${label}  [${levelLabel}]`),
      marginX + 3,
      y + 4.5,
      { maxWidth: contentW - 55 }
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(71, 85, 105);
    const stat =
      itemCount === 0
        ? 'No items'
        : `${itemCount} ${itemCount === 1 ? 'item' : 'items'} | ${unitCount} units`;
    doc.text(stat, pageW - marginX - 2.5, y + 4.5, { align: 'right' });
    y += groupH;
  };

  if (groupByCategoryTree && allCategories && allCategories.length > 0) {
    const productsByCat = new Map<string, Product[]>();
    const uncategorized: Product[] = [];

    for (const p of products) {
      const effId = getProductEffectiveCategoryId(p, categoryMap);
      if (effId && categoryMap[effId]) {
        const list = productsByCat.get(effId) ?? [];
        list.push(p);
        productsByCat.set(effId, list);
      } else {
        uncategorized.push(p);
      }
    }

    const fullTree = flattenCategoryTree(allCategories, categoryMap, childrenMap);
    const scopedTree = scopeRootId
      ? fullTree.filter((node) => node.path.some((c) => c.id === scopeRootId))
      : fullTree;

    const baseDepth = scopeRootId
      ? Math.max(0, getCategoryPath(scopeRootId, categoryMap).length - 1)
      : 0;

    // Precompute which nodes have any matching product in their subtree
    const hasSubtreeProducts = (nodeId: string): boolean => {
      if ((productsByCat.get(nodeId)?.length ?? 0) > 0) return true;
      const kids = childrenMap?.[nodeId] ?? [];
      return kids.some((k) => hasSubtreeProducts(k.id));
    };

    const renderedIds = new Set<string>();
    scopedTree.forEach((node) => {
      const direct = (productsByCat.get(node.category.id) ?? []).sort((a, b) =>
        a.name.localeCompare(b.name)
      );
      const shouldShow =
        direct.length > 0 || (includeEmptySubcategories ? true : hasSubtreeProducts(node.category.id));
      if (!shouldShow) return;

      renderedIds.add(node.category.id);
      const relDepth = Math.max(0, node.depth - baseDepth);
      const units = direct.reduce((s, p) => s + p.stock, 0);
      drawGroupHeader(node.pathLabel, relDepth, direct.length, units);
      direct.forEach((p, idx) => drawProductRow(p, idx));
    });

    // Fallback for any product whose category wasn't in scopedTree
    productsByCat.forEach((list, catId) => {
      if (renderedIds.has(catId)) return;
      const label = categoryMap[catId]?.name || 'Other';
      const sorted = [...list].sort((a, b) => a.name.localeCompare(b.name));
      drawGroupHeader(label, 0, sorted.length, sorted.reduce((s, p) => s + p.stock, 0));
      sorted.forEach((p, idx) => drawProductRow(p, idx));
    });

    if (uncategorized.length > 0) {
      const sorted = [...uncategorized].sort((a, b) => a.name.localeCompare(b.name));
      drawGroupHeader('Uncategorized', 0, sorted.length, sorted.reduce((s, p) => s + p.stock, 0));
      sorted.forEach((p, idx) => drawProductRow(p, idx));
    }
  } else {
    products.forEach((p, idx) => drawProductRow(p, idx));
  }

  // Add page numbers across all pages
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      safePdfText(`${shopName || 'ElectroFix Pro'} | ${filterSummary}`),
      marginX,
      footerY
    );
    doc.text(`Page ${i} of ${totalPages}`, pageW - marginX, footerY, {
      align: 'right',
    });
  }

  const filename =
    opts.filename ||
    `electrofix_inventory_${skuItemsOnly ? 'sku_' : ''}${todayISO()}.pdf`;
  doc.save(filename);
  return filename;
}

export interface CategoryTreePdfRow {
  depth: number;
  name: string;
  fullPath: string;
  type: string;
  directCount: number;
  totalCount: number;
}

export interface CategoryPdfExportOptions {
  shopName: string;
  address?: string;
  phone?: string;
  filterSummary: string;
  rows: CategoryTreePdfRow[];
  filename?: string;
}

/**
 * Generates an A4 Landscape PDF listing all categories, subcategories, and
 * arbitrarily deep nested subcategories with hierarchy indentation.
 */
export function downloadCategoriesPdf(opts: CategoryPdfExportOptions): string {
  const { shopName, address, phone, filterSummary, rows } = opts;

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = 297;
  const pageH = 210;
  const marginX = 12;
  const contentW = pageW - marginX * 2; // 273mm
  const footerY = pageH - 9;
  const maxBodyY = pageH - 16;

  const columns: PdfColumn[] = [
    { header: 'Level', width: 20 },
    { header: 'Category / Subcategory Name', width: 78 },
    { header: 'Full Hierarchy Path', width: 105 },
    { header: 'Type', width: 28 },
    { header: 'Direct', width: 20, align: 'right' },
    { header: 'Total (Incl. Sub)', width: 22, align: 'right' },
  ];

  const todayStr = formatShortDate(todayISO());

  const drawHeader = () => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text(safePdfText(shopName || 'ElectroFix Pro'), marginX, 14);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    const subLine = [address, phone].filter(Boolean).join(' | ');
    if (subLine) doc.text(safePdfText(subLine), marginX, 19);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(30, 64, 175);
    doc.text('CATEGORIES & SUBCATEGORIES TREE', pageW - marginX, 14, {
      align: 'right',
    });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`Generated: ${todayStr}`, pageW - marginX, 19, { align: 'right' });

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(marginX, 23, contentW, 11, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    doc.text(safePdfText(`Filter: ${filterSummary}`), marginX + 3, 29.7, {
      maxWidth: 160,
    });

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(`${rows.length} categories / subcategories`, pageW - marginX - 3, 29.7, {
      align: 'right',
    });
    return 39;
  };

  const drawTableHeader = (y: number): number => {
    doc.setFillColor(15, 23, 42);
    doc.rect(marginX, y, contentW, 7.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);
    let x = marginX;
    for (const col of columns) {
      const tx = col.align === 'right' ? x + col.width - 2 : x + 2;
      doc.text(col.header, tx, y + 5, { align: col.align || 'left' });
      x += col.width;
    }
    return y + 7.5;
  };

  const fitCell = (value: string, maxWidthMm: number): string => {
    const clean = safePdfText(value);
    const lines = doc.splitTextToSize(clean, Math.max(8, maxWidthMm - 4)) as string[];
    if (lines.length <= 1) return clean;
    const first = lines[0];
    return first.length > 3 ? `${first.slice(0, first.length - 2)}..` : first;
  };

  let y = drawHeader();
  y = drawTableHeader(y);

  const rowH = 6.8;
  rows.forEach((r, idx) => {
    if (y + rowH > maxBodyY) {
      doc.addPage('a4', 'landscape');
      y = 14;
      y = drawTableHeader(y);
    }
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(marginX, y, contentW, rowH, 'F');
    }
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.15);
    doc.line(marginX, y + rowH, marginX + contentW, y + rowH);

    const indent = r.depth > 0 ? `${'  '.repeat(Math.min(r.depth, 6))}> ` : '';
    const values = [
      `Level ${r.depth + 1}`,
      `${indent}${r.name}`,
      r.fullPath,
      r.type === 'Repair Part' ? 'Repair Part' : 'Retail',
      String(r.directCount),
      String(r.totalCount),
    ];

    let x = marginX;
    columns.forEach((col, cIdx) => {
      if (cIdx === 1) {
        doc.setFont('helvetica', r.depth === 0 ? 'bold' : 'normal');
        doc.setTextColor(15, 23, 42);
      } else if (cIdx === 0) {
        doc.setFont('courier', 'normal');
        doc.setTextColor(100, 116, 139);
      } else {
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(51, 65, 85);
      }
      doc.setFontSize(7.5);
      const tx = col.align === 'right' ? x + col.width - 2 : x + 2;
      doc.text(fitCell(values[cIdx] ?? '', col.width), tx, y + 4.6, {
        align: col.align || 'left',
      });
      x += col.width;
    });

    y += rowH;
  });

  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(safePdfText(`${shopName || 'ElectroFix Pro'} | ${filterSummary}`), marginX, footerY);
    doc.text(`Page ${i} of ${totalPages}`, pageW - marginX, footerY, { align: 'right' });
  }

  const filename = opts.filename || `electrofix_categories_tree_${todayISO()}.pdf`;
  doc.save(filename);
  return filename;
}
