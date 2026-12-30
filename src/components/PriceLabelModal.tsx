import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Download, Minus, Plus, Printer, Tag, X } from 'lucide-react';
import { Product } from '../types';
import { encodeCode128B } from '../utils/barcode';
import { downloadPriceLabelPdf } from '../utils/labelPdf';
import { formatNPR } from '../utils/storage';
import { AmountInput } from './AmountInput';
import { formatDualDateStrings } from './DualDate';

interface PriceLabelModalProps {
  product: Product | null;
  shopName: string;
  defaultDetail?: string;
  isJustAdded?: boolean;
  onClose: () => void;
}

export const PriceLabelModal: React.FC<PriceLabelModalProps> = ({
  product,
  shopName,
  defaultDetail = '',
  isJustAdded = false,
  onClose,
}) => {
  const [detailLine, setDetailLine] = useState(defaultDetail);
  const [copies, setCopies] = useState(1);
  const [showShopName, setShowShopName] = useState(true);
  const [showMrpPrefix, setShowMrpPrefix] = useState(true);
  const [showBarcode, setShowBarcode] = useState(true);
  const [showDate, setShowDate] = useState(false);
  const [savedFilename, setSavedFilename] = useState<string | null>(null);

  useEffect(() => {
    if (!product) return;
    setDetailLine(defaultDetail);
    setCopies(1);
    setSavedFilename(null);
  }, [product, defaultDetail]);

  const barcode = useMemo(() => {
    if (!product || !showBarcode) return null;
    return encodeCode128B(product.sku || product.id);
  }, [product, showBarcode]);

  if (!product) return null;

  const displayShop = (shopName || 'ElectroFix Pro').trim().toUpperCase();
  const displaySku = (product.sku || 'PRD-0000').trim();
  const displayDetail = detailLine.trim();
  const priceText = `${showMrpPrefix ? 'MRP: ' : ''}${formatNPR(product.sellPrice)}`;
  const safeCopies = Math.max(1, Math.min(200, Math.round(copies || 1)));

  const handleSavePdf = () => {
    const filename = downloadPriceLabelPdf({
      shopName: shopName || 'ElectroFix Pro',
      product,
      detailLine: displayDetail,
      copies: safeCopies,
      showShopName,
      showMrpPrefix,
      showBarcode,
      showDate,
    });
    setSavedFilename(filename);
    window.setTimeout(() => setSavedFilename(null), 3500);
  };

  const handlePrint = () => {
    window.print();
  };

  const quickCopyCounts = [1, 2, 5, 10];
  const stockCount =
    product.stock > 0 && product.stock <= 200 && !quickCopyCounts.includes(product.stock)
      ? product.stock
      : null;

  const renderBarcodeSvg = (heightClass: string, printHeightMm?: number) => {
    if (!barcode || barcode.totalModules <= 0) return null;
    return (
      <svg
        viewBox={`0 0 ${barcode.totalModules} 32`}
        preserveAspectRatio="none"
        shapeRendering="crispEdges"
        className={`w-full block ${heightClass}`}
        style={printHeightMm ? { height: `${printHeightMm}mm` } : undefined}
        aria-label={`Barcode for ${displaySku}`}
      >
        {barcode.bars.map((bar, idx) => (
          <rect key={idx} x={bar.x} y={0} width={bar.width} height={32} fill="#000000" />
        ))}
      </svg>
    );
  };

  return (
    <>
      {/* Scoped page size only while PriceLabelModal is open so ReceiptModal is unaffected */}
      <style>{`@media print { @page { size: 40mm 30mm; margin: 0; } }`}</style>

      <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 no-print">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[92vh]">
          {/* Header */}
          <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-200">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                <Tag className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900 leading-tight truncate">
                  {isJustAdded ? 'Product Added — Print Price Label' : 'Print Price Label'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Exact 40mm × 30mm thermal sticker · Print directly or save as PDF
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
              aria-label="Close label preview"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-5 space-y-5 overflow-y-auto">
            {/* Scaled-up 40mm × 30mm live preview (8px = 1mm) */}
            <div className="bg-slate-100/90 border border-dashed border-slate-300 rounded-xl p-5 flex flex-col items-center justify-center gap-2.5">
              <div className="w-[320px] max-w-full aspect-[4/3] bg-white border border-slate-300 rounded shadow-sm px-4 py-3 flex flex-col justify-between text-center overflow-hidden select-none">
                <div className="flex flex-col items-center gap-1 min-w-0">
                  {showShopName && (
                    <div className="w-full pb-1 border-b border-slate-200">
                      <p className="text-[10px] font-bold tracking-[0.06em] text-slate-600 truncate">
                        {displayShop}
                      </p>
                    </div>
                  )}
                  <p className="text-[15px] font-extrabold text-slate-900 leading-[1.18] line-clamp-2 w-full">
                    {product.name}
                  </p>
                  {displayDetail && (
                    <p className="text-[10px] font-medium text-slate-500 truncate w-full leading-tight">
                      {displayDetail}
                    </p>
                  )}
                </div>

                <div className="my-0.5">
                  <p className="text-[20px] font-black text-black leading-none tracking-tight tabular-nums">
                    {priceText}
                  </p>
                </div>

                <div className="flex flex-col items-center gap-1 w-full">
                  {showBarcode && (
                    <div className="w-[92%]">{renderBarcodeSvg('h-[46px]')}</div>
                  )}
                  <p
                    className={`font-mono font-bold text-slate-900 leading-none tracking-wide ${
                      showBarcode ? 'text-[12px]' : 'text-[14px]'
                    }`}
                  >
                    {showBarcode ? displaySku : `SKU: ${displaySku}`}
                  </p>
                  {showDate && (() => {
                    const { bs, ad } = formatDualDateStrings(product.arrivalDate);
                    return (
                      <p className="text-[7.5px] leading-none font-bold flex items-baseline justify-center gap-1 whitespace-nowrap">
                        <span className="text-slate-500 font-normal">Arr:</span>
                        <span className="text-blue-700">{bs}</span>
                        <span className="text-slate-900">{ad}</span>
                      </p>
                    );
                  })()}
                </div>
              </div>
              <div className="flex items-center gap-3 text-[11px] font-medium text-slate-500 tabular-nums">
                <span>Width: 40 mm</span>
                <span className="text-slate-300">•</span>
                <span>Height: 30 mm</span>
                <span className="text-slate-300">•</span>
                <span>
                  {safeCopies} {safeCopies === 1 ? 'label' : 'labels'}
                </span>
              </div>
            </div>

            {/* Label Details & Options */}
            <div className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Details Line (optional)
                </label>
                <input
                  type="text"
                  value={detailLine}
                  onChange={(e) => setDetailLine(e.target.value)}
                  placeholder="e.g. Spare Parts › Displays · Original"
                  maxLength={60}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Number of Copies
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center border border-slate-300 rounded-lg overflow-hidden bg-white">
                    <button
                      type="button"
                      onClick={() => setCopies((c) => Math.max(1, c - 1))}
                      className="px-2.5 py-2 text-slate-600 hover:bg-slate-100 transition-colors"
                      aria-label="Decrease copies"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <AmountInput
                      allowDecimal={false}
                      value={copies}
                      onValueChange={(val) => setCopies(Math.min(200, val))}
                      placeholder="1"
                      className="w-14 text-center text-sm font-semibold text-slate-900 py-1.5 focus:outline-none tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => setCopies((c) => Math.min(200, c + 1))}
                      className="px-2.5 py-2 text-slate-600 hover:bg-slate-100 transition-colors"
                      aria-label="Increase copies"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {quickCopyCounts.map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setCopies(n)}
                        className={`px-2.5 py-1.5 text-xs font-semibold rounded-md border transition-colors tabular-nums ${
                          safeCopies === n
                            ? 'bg-blue-700 text-white border-blue-700'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                    {stockCount !== null && (
                      <button
                        type="button"
                        onClick={() => setCopies(stockCount)}
                        className={`px-2.5 py-1.5 text-xs font-semibold rounded-md border transition-colors tabular-nums ${
                          safeCopies === stockCount
                            ? 'bg-blue-700 text-white border-blue-700'
                            : 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
                        }`}
                      >
                        Stock ({stockCount})
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showShopName}
                    onChange={(e) => setShowShopName(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  Show Shop Name
                </label>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showMrpPrefix}
                    onChange={(e) => setShowMrpPrefix(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  Show &ldquo;MRP:&rdquo; Prefix
                </label>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showBarcode}
                    onChange={(e) => setShowBarcode(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  Show Barcode
                </label>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showDate}
                    onChange={(e) => setShowDate(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  Show Arrival Date
                </label>
              </div>
            </div>

            {savedFilename && (
              <div className="flex items-center gap-2 px-3 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
                <Check className="w-4 h-4 shrink-0" />
                <span className="truncate">Saved {savedFilename}</span>
              </div>
            )}
          </div>

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-200 bg-slate-50/70">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors"
            >
              {isJustAdded ? 'Skip / Close' : 'Close'}
            </button>
            <button
              type="button"
              onClick={handleSavePdf}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-blue-800 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg transition-colors"
            >
              <Download className="w-4 h-4" />
              Save PDF (40×30mm)
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
            >
              <Printer className="w-4 h-4" />
              Print Label{safeCopies > 1 ? ` (${safeCopies})` : ''}
            </button>
          </div>
        </div>
      </div>

      {/* Portal print sheet so multi-label thermal output paginates cleanly across 40mm × 30mm pages */}
      {createPortal(
        <div id="printable-label-sheet" className="hidden print:block" aria-hidden="true">
          {Array.from({ length: safeCopies }).map((_, copyIdx) => (
            <div
              key={copyIdx}
              className="label-40x30 flex flex-col justify-between items-center text-center"
            >
              <div className="w-full flex flex-col items-center">
                {showShopName && (
                  <div
                    className="w-full border-b border-slate-400"
                    style={{ paddingBottom: '0.5mm', marginBottom: '0.7mm' }}
                  >
                    <p
                      className="font-bold tracking-wider truncate"
                      style={{ fontSize: '4.6pt', lineHeight: 1.15 }}
                    >
                      {displayShop}
                    </p>
                  </div>
                )}
                <p
                  className="font-bold text-black w-full overflow-hidden"
                  style={{
                    fontSize: '6.6pt',
                    lineHeight: 1.18,
                    maxHeight: '5.5mm',
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                  }}
                >
                  {product.name}
                </p>
                {displayDetail && (
                  <p
                    className="text-slate-700 truncate w-full"
                    style={{ fontSize: '4.5pt', lineHeight: 1.15, marginTop: '0.3mm' }}
                  >
                    {displayDetail}
                  </p>
                )}
              </div>

              <p
                className="font-extrabold text-black tabular-nums leading-none"
                style={{ fontSize: '8.8pt', margin: '0.4mm 0' }}
              >
                {priceText}
              </p>

              <div className="w-full flex flex-col items-center">
                {showBarcode && (
                  <div style={{ width: '92%', marginBottom: '0.4mm' }}>
                    {renderBarcodeSvg('', showDate ? 5.6 : 6.6)}
                  </div>
                )}
                <p
                  className="font-mono font-bold text-black leading-none"
                  style={{ fontSize: showBarcode ? '5.6pt' : '6.8pt' }}
                >
                  {showBarcode ? displaySku : `SKU: ${displaySku}`}
                </p>
                {showDate && (() => {
                  const { bs, ad } = formatDualDateStrings(product.arrivalDate);
                  return (
                    <p
                      className="leading-none font-bold flex items-baseline justify-center gap-1 whitespace-nowrap"
                      style={{ fontSize: '3.6pt', marginTop: '0.4mm' }}
                    >
                      <span className="text-slate-700 font-normal">Arr:</span>
                      <span className="text-black">{bs}</span>
                      <span className="text-black">{ad}</span>
                    </p>
                  );
                })()}
              </div>
            </div>
          ))}
        </div>,
        document.body
      )}
    </>
  );
};
