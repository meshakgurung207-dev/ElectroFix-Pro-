import { jsPDF } from 'jspdf';
import { Product } from '../types';
import { encodeCode128B } from './barcode';
import { formatNPR, formatShortDate } from './storage';

export interface PriceLabelOptions {
  shopName: string;
  product: Product;
  detailLine: string;
  copies: number;
  showShopName: boolean;
  showMrpPrefix: boolean;
  showBarcode: boolean;
  showDate: boolean;
}

function safePdfText(value: string | undefined | null): string {
  if (!value) return '';
  return String(value)
    .replace(/\u2014|\u2013/g, '-')
    .replace(/\u00b7/g, '|')
    .replace(/\u00d7/g, 'x')
    .replace(/\u203a/g, '>')
    .replace(/\u2018|\u2019/g, "'")
    .replace(/\u201c|\u201d/g, '"');
}

/**
 * Generates an exact 40mm x 30mm vector PDF with one label per page
 * for thermal sticker printers (Xprinter, TSC, Rongta, Zebra, etc.).
 */
export function downloadPriceLabelPdf(opts: PriceLabelOptions): string {
  const {
    shopName,
    product,
    detailLine,
    copies,
    showShopName,
    showMrpPrefix,
    showBarcode,
    showDate,
  } = opts;

  const pageW = 40;
  const pageH = 30;
  const marginX = 2;
  const contentW = pageW - marginX * 2;
  const totalCopies = Math.max(1, Math.min(200, Math.round(copies || 1)));

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [pageW, pageH],
  });

  const barcode = showBarcode ? encodeCode128B(product.sku || product.id) : null;
  const cleanShop = safePdfText(shopName || 'ElectroFix Pro');
  const cleanName = safePdfText(product.name);
  const cleanDetail = safePdfText(detailLine.trim());
  const cleanSku = safePdfText(product.sku || 'PRD-0000');
  const priceText = `${showMrpPrefix ? 'MRP: ' : ''}${formatNPR(product.sellPrice)}`;

  for (let copy = 0; copy < totalCopies; copy++) {
    if (copy > 0) doc.addPage([pageW, pageH], 'landscape');

    let y = 2.6;

    // Optional shop name header
    if (showShopName) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(4.7);
      doc.setTextColor(71, 85, 105);
      doc.text(cleanShop.toUpperCase(), pageW / 2, y, {
        align: 'center',
        maxWidth: contentW,
      });
      y += 2.3;

      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.15);
      doc.line(marginX, y - 0.8, pageW - marginX, y - 0.8);
      y += 1.0;
    } else {
      y += 0.6;
    }

    // Product name (max 2 concise lines)
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(15, 23, 42);
    const wrappedName = (doc.splitTextToSize(cleanName, contentW) as string[]).slice(0, 2);
    for (const line of wrappedName) {
      doc.text(line, pageW / 2, y, { align: 'center' });
      y += 2.55;
    }

    // Optional detail line (category / subcategory / custom note)
    if (cleanDetail) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(4.5);
      doc.setTextColor(71, 85, 105);
      const wrappedDetail = (doc.splitTextToSize(cleanDetail, contentW) as string[]).slice(0, 1);
      doc.text(wrappedDetail[0] || '', pageW / 2, y - 0.2, { align: 'center' });
      y += 1.9;
    }

    // Prominent MRP / Selling Price
    y += 0.7;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(0, 0, 0);
    doc.text(priceText, pageW / 2, y, { align: 'center' });

    // Optional arrival date just beneath price when barcode is hidden or tight
    const bottomY = pageH - 2.0;
    const skuY = showDate ? bottomY - 1.7 : bottomY;

    // Code 128B vector barcode
    if (barcode && barcode.totalModules > 0) {
      const barTop = Math.min(y + 1.2, skuY - 8.2);
      const maxBarH = Math.max(4.5, skuY - 2.3 - barTop);
      const barAreaW = contentW - 1.5;
      const modW = barAreaW / barcode.totalModules;
      const startX = (pageW - barcode.totalModules * modW) / 2;

      doc.setFillColor(0, 0, 0);
      for (const b of barcode.bars) {
        doc.rect(startX + b.x * modW, barTop, b.width * modW, maxBarH, 'F');
      }
    }

    // SKU code
    doc.setFont('courier', 'bold');
    doc.setFontSize(showBarcode ? 5.6 : 6.8);
    doc.setTextColor(15, 23, 42);
    doc.text(showBarcode ? cleanSku : `SKU: ${cleanSku}`, pageW / 2, skuY, { align: 'center' });

    if (showDate) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(4.1);
      doc.setTextColor(100, 116, 139);
      doc.text(`Mfd/Arr: ${safePdfText(formatShortDate(product.arrivalDate))}`, pageW / 2, bottomY, {
        align: 'center',
      });
    }
  }

  const safeSku = (product.sku || 'item').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const filename = `label_${safeSku}_40x30mm.pdf`;
  doc.save(filename);
  return filename;
}
