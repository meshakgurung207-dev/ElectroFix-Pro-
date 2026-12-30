import React, { useMemo, useRef, useState } from 'react';
import {
  Ban,
  Banknote,
  Calculator,
  Calendar,
  CornerDownRight,
  Download,
  Minus,
  Package,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  AppData,
  CashbookEntry,
  Category,
  PaymentMethod,
  ReceiptPayload,
  RepairTicket,
  Sale,
  SaleItem,
} from '../types';
import { downloadCSV, formatNPR, formatShortDate, genId, todayISO } from '../utils/storage';
import {
  buildCategoryMap,
  buildChildrenMap,
  getCategoryPath,
  getProductCategoryDisplay,
  productMatchesCategorySubtree,
} from '../utils/categories';
import {
  PaymentSplitMap,
  SplitPaymentInput,
  createEmptySplits,
  formatSplitSummary,
  getActiveSplits,
  getQuickCashOptions,
  resolvePaymentWithCashChange,
  sumSplits,
} from './SplitPaymentInput';
import { EditSaleModal } from './EditSaleModal';
import { AmountInput } from './AmountInput';
import { adToBS, formatBSDate } from '../utils/bsCalendar';
import { DualCalendarWidget, formatDualDateSummary } from './DualCalendarWidget';
import { DualDate } from './DualDate';
import { getCalendarVisibility, isVisibleForRole } from '../utils/menuVisibility';

interface PosViewProps {
  data: AppData;
  ownerUnlocked: boolean;
  cart: SaleItem[];
  setCart: React.Dispatch<React.SetStateAction<SaleItem[]>>;
  onCompleteSale: (sale: Sale) => void;
  onCollectDue: (saleId: string, splits: { method: PaymentMethod; amount: number }[]) => void;
  onVoidSale: (saleId: string, reason: string) => void;
  onDeleteSale: (
    saleId: string,
    options: { restoreStock: boolean; removeCashbook: boolean }
  ) => void;
  onEditSale: (updated: Sale) => void;
  onPrintReceipt: (receipt: ReceiptPayload) => void;
  onRecordExport: (detail: string) => void;
  pendingRepairForPos?: RepairTicket | null;
  onClearPendingRepair?: () => void;
  onAddCashbookEntries?: (entries: CashbookEntry[]) => void;
}

export const PosView: React.FC<PosViewProps> = ({
  data,
  ownerUnlocked,
  cart,
  setCart,
  onCompleteSale,
  onCollectDue,
  onVoidSale,
  onDeleteSale,
  onEditSale,
  onPrintReceipt,
  onRecordExport,
  pendingRepairForPos,
  onClearPendingRepair,
  onAddCashbookEntries,
}) => {
  const [subTab, setSubTab] = useState<'checkout' | 'history'>('checkout');
  const [panelMode, setPanelMode] = useState<'bill' | 'expense'>('bill');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogFilter, setCatalogFilter] = useState<'all' | 'retail' | 'repairs'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [subCategoryFilter, setSubCategoryFilter] = useState<string>('All');

  // Checkout customer & payment state (cart is lifted to App.tsx)
  const [customerName, setCustomerName] = useState('Walk-in Customer');
  const [customerPhone, setCustomerPhone] = useState('');
  const [description, setDescription] = useState('');
  const [customAmount, setCustomAmount] = useState(0);
  const [discount, setDiscount] = useState(0);
  const [selectedMethods, setSelectedMethods] = useState<PaymentMethod[]>(['Cash']);
  const [splitAmounts, setSplitAmounts] = useState<PaymentSplitMap>(() => createEmptySplits());
  const [checkoutError, setCheckoutError] = useState('');
  const [lastCompletedSale, setLastCompletedSale] = useState<Sale | null>(null);
  const directAmountInputRef = useRef<HTMLInputElement | null>(null);

  // Quick expense logging state (synced to Cashbook)
  const [expenseDate, setExpenseDate] = useState<string>(todayISO());
  const [expenseAmount, setExpenseAmount] = useState<number>(0);
  const [expenseDescription, setExpenseDescription] = useState<string>('');
  const [expenseMethods, setExpenseMethods] = useState<PaymentMethod[]>(['Cash']);
  const [expenseSplits, setExpenseSplits] = useState<PaymentSplitMap>(() => createEmptySplits());
  const [expenseError, setExpenseError] = useState<string>('');
  const [lastLoggedExpense, setLastLoggedExpense] = useState<{
    amount: number;
    description: string;
    methodSummary: string;
  } | null>(null);

  const focusQuickPriceInput = (prefillName?: string) => {
    if (prefillName !== undefined) {
      setDescription(prefillName);
    }
    setSubTab('checkout');
    setPanelMode('bill');
    window.setTimeout(() => {
      directAmountInputRef.current?.focus();
      directAmountInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  };

  const todayExpenses = useMemo(() => {
    const today = todayISO();
    return [...data.cashbook]
      .filter((c) => c.type === 'Expense' && c.date === today)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [data.cashbook]);

  const handleSaveExpense = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddCashbookEntries) return;
    const activeSplits = getActiveSplits(expenseMethods, expenseSplits, expenseAmount > 0 ? expenseAmount : undefined);
    const totalFromSplits = sumSplits(activeSplits);
    const effectiveAmount = expenseAmount > 0 ? expenseAmount : totalFromSplits;
    if (effectiveAmount <= 0) {
      setExpenseError('Enter an expense amount greater than 0.');
      return;
    }
    if (activeSplits.length > 1 && totalFromSplits !== expenseAmount && expenseAmount > 0) {
      setExpenseError(`Split payment amounts (${formatNPR(totalFromSplits)}) must match expense amount (${formatNPR(expenseAmount)}).`);
      return;
    }
    const entriesSplits =
      activeSplits.length > 0 && totalFromSplits > 0
        ? activeSplits
        : [{ method: expenseMethods[0] ?? 'Cash', amount: effectiveAmount }];
    const nowIso = new Date().toISOString();
    const baseDesc = expenseDescription.trim() || 'Quick Expense';
    const entries: CashbookEntry[] = entriesSplits.map((sp) => ({
      id: genId('cb'),
      date: expenseDate || todayISO(),
      createdAt: nowIso,
      type: 'Expense',
      category: 'Other Expense',
      description: entriesSplits.length > 1 ? `${baseDesc} (${sp.method})` : baseDesc,
      amount: sp.amount,
      method: sp.method,
      refType: 'manual',
    }));
    onAddCashbookEntries(entries);
    setLastLoggedExpense({
      amount: effectiveAmount,
      description: baseDesc,
      methodSummary: entriesSplits.map((sp) => `${sp.method} ${formatNPR(sp.amount)}`).join(' + '),
    });
    setExpenseAmount(0);
    setExpenseDescription('');
    setExpenseMethods(['Cash']);
    setExpenseSplits(createEmptySplits());
    setExpenseError('');
  };

  // History state
  const [historySearch, setHistorySearch] = useState('');
  const [historyCategoryFilter, setHistoryCategoryFilter] = useState<string>('All');
  const [historyDateFilter, setHistoryDateFilter] = useState<string>('');
  const [showCalendar, setShowCalendar] = useState(false);
  const canViewCalendar = isVisibleForRole(
    getCalendarVisibility(data.settings),
    ownerUnlocked
  );
  const [dueOnly, setDueOnly] = useState(false);
  const [showChangeCalc, setShowChangeCalc] = useState(false);
  const [calcBillInput, setCalcBillInput] = useState('');
  const [calcGivenInput, setCalcGivenInput] = useState('');

  // Collect due modal
  const [collectSale, setCollectSale] = useState<Sale | null>(null);
  const [collectMethods, setCollectMethods] = useState<PaymentMethod[]>(['Cash']);
  const [collectSplits, setCollectSplits] = useState<PaymentSplitMap>(() => createEmptySplits());
  const [collectError, setCollectError] = useState('');

  // Owner Edit sale modal
  const [editSaleTarget, setEditSaleTarget] = useState<Sale | null>(null);

  // Owner Void & Delete modals
  const [voidTarget, setVoidTarget] = useState<Sale | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Sale | null>(null);
  const [deleteRestoreStock, setDeleteRestoreStock] = useState(true);
  const [deleteRemoveCashbook, setDeleteRemoveCashbook] = useState(true);

  const readyRepairs = useMemo(
    () =>
      data.repairs.filter(
        (r) => !r.posSaleId && (r.status === 'Ready for Pickup' || r.status === 'Delivered')
      ),
    [data.repairs]
  );

  const addRepairToCart = React.useCallback((r: RepairTicket) => {
    const partsTotal = r.partsUsed.reduce((s, p) => s + p.qty * p.unitPrice, 0);
    const partsCost = r.partsUsed.reduce((s, p) => s + p.qty * p.unitCost, 0);
    const total = partsTotal + r.laborCharge;
    const netPrice = Math.max(0, total - r.deposit);

    setCart((prev) => {
      if (prev.some((i) => i.kind === 'repair' && i.refId === r.id)) return prev;
      return [
        ...prev,
        {
          kind: 'repair',
          refId: r.id,
          name: `Repair ${r.ticketNo} · ${r.deviceModel}${r.deposit > 0 ? ` (less ${formatNPR(r.deposit)} dep.)` : ''}`,
          qty: 1,
          unitPrice: netPrice,
          unitCost: partsCost,
        },
      ];
    });
    setCustomerName(r.customerName);
    setCustomerPhone(r.customerPhone);
    setSubTab('checkout');
  }, []);

  React.useEffect(() => {
    if (pendingRepairForPos) {
      addRepairToCart(pendingRepairForPos);
      onClearPendingRepair?.();
    }
  }, [pendingRepairForPos, addRepairToCart, onClearPendingRepair]);

  const addProductToCart = (productId: string) => {
    const prod = data.products.find((p) => p.id === productId);
    if (!prod || prod.stock <= 0) return;

    setCart((prev) => {
      const existing = prev.find((i) => i.kind === 'product' && i.refId === prod.id);
      if (existing) {
        if (existing.qty >= prod.stock) return prev;
        return prev.map((i) =>
          i.kind === 'product' && i.refId === prod.id ? { ...i, qty: i.qty + 1 } : i
        );
      }
      return [
        ...prev,
        {
          kind: 'product',
          refId: prod.id,
          name: prod.name,
          qty: 1,
          unitPrice: prod.sellPrice,
          unitCost: prod.costPrice,
        },
      ];
    });
    setCheckoutError('');
  };

  const updateCartQty = (idx: number, delta: number) => {
    setCart((prev) => {
      const item = prev[idx];
      if (!item) return prev;
      if (item.kind === 'repair') {
        return delta < 0 ? prev.filter((_, i) => i !== idx) : prev;
      }
      const isCustom = item.refId.startsWith('custom_');
      const prod = isCustom ? undefined : data.products.find((p) => p.id === item.refId);
      const maxStock = isCustom ? 999 : (prod?.stock ?? 999);
      const nextQty = item.qty + delta;
      if (nextQty <= 0) return prev.filter((_, i) => i !== idx);
      if (nextQty > maxStock) return prev;
      return prev.map((it, i) => (i === idx ? { ...it, qty: nextQty } : it));
    });
  };

  const updateCartItemPrice = (idx: number, nextPrice: number) => {
    if (!ownerUnlocked) return;
    const clean = Math.max(0, Number.isFinite(nextPrice) ? nextPrice : 0);
    setCart((prev) =>
      prev.map((it, i) => (i === idx ? { ...it, unitPrice: clean } : it))
    );
  };

  const cartSubtotal = cart.reduce((s, i) => s + i.qty * i.unitPrice, 0);
  const directPrice = Math.max(0, Number(customAmount || 0));
  const subtotal = cartSubtotal + directPrice;
  const total = Math.max(0, subtotal - Number(discount || 0));
  const paymentResolution = useMemo(
    () => resolvePaymentWithCashChange(selectedMethods, splitAmounts, total),
    [selectedMethods, splitAmounts, total]
  );
  const {
    splits: checkoutSplits,
    paidAmount,
    dueAmount,
    overpaidAmount,
    cashTendered,
    changeReturned: changeToReturn,
  } = paymentResolution;

  // Live Sales standalone quick change calculator
  const calcBill = calcBillInput.trim() === '' ? 0 : Math.max(0, Number(calcBillInput) || 0);
  const calcGiven = calcGivenInput.trim() === '' ? null : Math.max(0, Number(calcGivenInput) || 0);
  const calcReturn = calcGiven !== null && calcGiven >= calcBill ? calcGiven - calcBill : 0;
  const calcShort = calcGiven !== null && calcGiven < calcBill ? calcBill - calcGiven : 0;
  const calcQuickOptions = useMemo(() => getQuickCashOptions(calcBill), [calcBill]);

  const nextInvoiceNo = useMemo(() => {
    const nextInv =
      data.sales.reduce((max, s) => {
        const m = parseInt(s.invoiceNo.replace(/\D/g, ''), 10);
        return Number.isFinite(m) && m > max ? m : max;
      }, 2080) + 1;
    return `INV-${nextInv}`;
  }, [data.sales]);

  const handleCheckout = (e: React.FormEvent) => {
    e.preventDefault();
    if (overpaidAmount > 0) {
      setCheckoutError(`Split payments exceed grand total by ${formatNPR(overpaidAmount)}.`);
      return;
    }
    if (dueAmount > 0 && (!customerName.trim() || customerName.trim().toLowerCase() === 'walk-in customer')) {
      setCheckoutError('Please enter the customer name for Udhar / Credit Due tracking.');
      return;
    }

    const today = todayISO();
    const payments = checkoutSplits.map((sp) => ({
      id: genId('pay'),
      amount: sp.amount,
      method: sp.method,
      date: today,
    }));
    const primaryMethod: PaymentMethod = payments[0]?.method ?? selectedMethods[0] ?? 'Cash';
    const trimmedDescription = description.trim();

    const sale: Sale = {
      id: genId('sale'),
      invoiceNo: nextInvoiceNo,
      date: today,
      createdAt: new Date().toISOString(),
      customerName: customerName.trim() || 'Walk-in Customer',
      customerPhone: customerPhone.trim(),
      description: trimmedDescription || undefined,
      items: [
        ...cart,
        ...(directPrice > 0
          ? [
              {
                kind: 'product' as const,
                refId: `custom_${genId('c')}`,
                name: trimmedDescription || 'Direct Sale',
                qty: 1,
                unitPrice: directPrice,
                unitCost: 0,
              },
            ]
          : []),
      ],
      discount: Number(discount || 0),
      subtotal,
      total,
      paidAmount,
      dueAmount,
      paymentMethod: primaryMethod,
      payments,
      ...(cashTendered !== undefined ? { cashTendered, changeReturned: changeToReturn } : {}),
      voided: false,
    };

    onCompleteSale(sale);
    setLastCompletedSale(sale);
    setCart([]);
    setCustomerName('Walk-in Customer');
    setCustomerPhone('');
    setDescription('');
    setCustomAmount(0);
    setDiscount(0);
    setSelectedMethods(['Cash']);
    setSplitAmounts(createEmptySplits());
    setCheckoutError('');
  };

  const canPrintDraft =
    cart.length > 0 ||
    description.trim().length > 0 ||
    customAmount > 0;

  const handlePrintDraftReceipt = () => {
    const today = todayISO();
    const payments = checkoutSplits.map((sp) => ({
      method: sp.method,
      amount: sp.amount,
      date: today,
    }));
    const primaryMethod: PaymentMethod = payments[0]?.method ?? selectedMethods[0] ?? 'Cash';
    onPrintReceipt({
      title: 'SALES INVOICE',
      refNo: nextInvoiceNo,
      date: today,
      customerName: customerName.trim() || 'Walk-in Customer',
      customerPhone: customerPhone.trim(),
      description: description.trim() || undefined,
      items: [
        ...cart.map((i) => ({ name: i.name, qty: i.qty, price: i.unitPrice })),
        ...(directPrice > 0
          ? [{ name: description.trim() || 'Direct Sale', qty: 1, price: directPrice }]
          : []),
      ],
      discount: Number(discount || 0),
      total,
      paid: paidAmount,
      due: dueAmount,
      paymentMethod: formatSplitSummary(
        payments.map((p, idx) => ({ id: `d_${idx}`, ...p })),
        primaryMethod
      ),
      payments,
      ...(cashTendered !== undefined ? { cashTendered, changeReturned: changeToReturn } : {}),
    });
  };

  const categoryMap = useMemo(() => buildCategoryMap(data.categories), [data.categories]);
  const subCategoriesByParent = useMemo(() => buildChildrenMap(data.categories), [data.categories]);
  const mainCategories = useMemo(
    () => data.categories.filter((c) => !c.parentId || !categoryMap[c.parentId]),
    [data.categories, categoryMap]
  );
  const productById = useMemo(() => {
    const map = new Map<string, (typeof data.products)[number]>();
    for (const p of data.products) map.set(p.id, p);
    return map;
  }, [data.products]);

  const subCategoryFilterRows = useMemo(() => {
    if (categoryFilter === 'All') return [];
    const rows: { parentId: string; options: Category[]; selectedId: string }[] = [];
    const activeTrail =
      subCategoryFilter !== 'All'
        ? getCategoryPath(subCategoryFilter, categoryMap).map((c) => c.id)
        : [categoryFilter];
    const startIdx = Math.max(0, activeTrail.indexOf(categoryFilter));
    const chain = activeTrail.slice(startIdx);

    for (let i = 0; i < chain.length; i++) {
      const parentId = chain[i];
      const kids = subCategoriesByParent[parentId] || [];
      if (kids.length === 0) break;
      const selectedId = chain[i + 1] ?? 'All';
      rows.push({ parentId, options: kids, selectedId });
    }
    return rows;
  }, [categoryFilter, subCategoryFilter, categoryMap, subCategoriesByParent]);

  const filteredCatalogProducts = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return data.products
      .filter((p) => (catalogFilter === 'retail' ? p.type === 'Retail Product' : true))
      .filter((p) => {
        if (categoryFilter === 'All') return true;
        return productMatchesCategorySubtree(p, categoryFilter, categoryMap, subCategoriesByParent);
      })
      .filter((p) => {
        if (subCategoryFilter === 'All') return true;
        return productMatchesCategorySubtree(p, subCategoryFilter, categoryMap, subCategoriesByParent);
      })
      .filter((p) => {
        if (!q) return true;
        const { fullPath } = getProductCategoryDisplay(p, categoryMap);
        return (
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          fullPath.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.type !== b.type) return a.type === 'Retail Product' ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
  }, [data.products, catalogSearch, catalogFilter, categoryFilter, subCategoryFilter, categoryMap, subCategoriesByParent]);

  const saleDates = useMemo(
    () => new Set(data.sales.filter((s) => !s.voided).map((s) => s.date)),
    [data.sales]
  );
  const todayDual = useMemo(() => formatDualDateSummary(todayISO()), []);

  const filteredSales = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return [...data.sales]
      .filter((s) => (dueOnly ? !s.voided && s.dueAmount > 0 : true))
      .filter((s) => (historyDateFilter ? s.date === historyDateFilter : true))
      .filter((s) => {
        if (historyCategoryFilter === 'All') return true;
        return s.items.some((item) => {
          if (item.kind !== 'product') return false;
          const prod = productById.get(item.refId);
          if (!prod) return false;
          return productMatchesCategorySubtree(
            prod,
            historyCategoryFilter,
            categoryMap,
            subCategoriesByParent
          );
        });
      })
      .filter((s) => {
        if (!q) return true;
        return (
          s.invoiceNo.toLowerCase().includes(q) ||
          s.customerName.toLowerCase().includes(q) ||
          s.customerPhone.toLowerCase().includes(q) ||
          (s.description && s.description.toLowerCase().includes(q)) ||
          s.paymentMethod.toLowerCase().includes(q) ||
          s.payments.some((p) => p.method.toLowerCase().includes(q)) ||
          s.items.some((i) => i.name.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [data.sales, historySearch, historyCategoryFilter, historyDateFilter, dueOnly, productById, categoryMap, subCategoriesByParent]);

  const totalOutstandingDue = useMemo(
    () => data.sales.filter((s) => !s.voided).reduce((s, x) => s + x.dueAmount, 0),
    [data.sales]
  );

  const handleExportCSV = () => {
    const headers = ['Invoice', 'Date (AD)', 'Date (BS)', 'Customer', 'Phone', 'Description', 'Payment Method', 'Total (NPR)', 'Paid (NPR)', 'Due (NPR)', 'Cash Given (NPR)', 'Change Returned (NPR)', 'Status', 'Items'];
    const rows = filteredSales.map((s) => [
      s.invoiceNo,
      s.date,
      formatBSDate(adToBS(s.date)),
      s.customerName,
      s.customerPhone,
      s.description || '',
      formatSplitSummary(s.payments, s.paymentMethod),
      s.total,
      s.paidAmount,
      s.dueAmount,
      s.cashTendered ?? '',
      s.changeReturned ?? '',
      s.voided ? 'Voided' : s.dueAmount > 0 ? 'Udhar / Partial' : 'Paid',
      s.items.map((i) => `${i.name} x${i.qty}`).join('; '),
    ]);
    downloadCSV(`electrofix_sales_${todayISO()}.csv`, headers, rows);
    onRecordExport(`Live Sales CSV exported (${filteredSales.length} records)`);
  };

  const openReceiptForSale = (s: Sale) => {
    onPrintReceipt({
      title: s.voided ? 'VOIDED INVOICE' : 'SALES INVOICE',
      refNo: s.invoiceNo,
      date: s.date,
      customerName: s.customerName,
      customerPhone: s.customerPhone,
      description: s.description,
      items: s.items.map((i) => ({ name: i.name, qty: i.qty, price: i.unitPrice })),
      discount: s.discount,
      total: s.total,
      paid: s.paidAmount,
      due: s.dueAmount,
      paymentMethod: formatSplitSummary(s.payments, s.paymentMethod),
      payments: s.payments.map((p) => ({ method: p.method, amount: p.amount, date: p.date })),
      cashTendered: s.cashTendered,
      changeReturned: s.changeReturned,
    });
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">POS & Live Sales</h1>
          <div className="mt-1.5 flex flex-wrap items-end gap-x-4 gap-y-1">
            <div className="text-sm font-bold leading-snug">
              <div className="text-blue-700">{todayDual.bs}</div>
              <div className="text-slate-900">{todayDual.ad}</div>
            </div>
            <div className="text-xs text-slate-500 pb-0.5">
              Udhar due:{' '}
              <span className="font-mono font-semibold text-amber-700 tabular-nums">
                {formatNPR(totalOutstandingDue)}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setSubTab('checkout')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                subTab === 'checkout' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Checkout Terminal
            </button>
            <button
              type="button"
              onClick={() => setSubTab('history')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                subTab === 'history' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Live Sales ({data.sales.length})
            </button>
          </div>

          {canViewCalendar && (
            <button
              type="button"
              onClick={() => setShowCalendar((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border rounded-lg whitespace-nowrap transition-colors ${
                showCalendar || historyDateFilter
                  ? 'text-blue-800 bg-blue-50 border-blue-200 hover:bg-blue-100'
                  : 'text-slate-700 bg-white border-slate-300 hover:bg-slate-50'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              {historyDateFilter ? formatBSDate(adToBS(historyDateFilter)) : 'Calendar (BS/AD)'}
            </button>
          )}

          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Expandable Dual Nepali (BS) & English (AD) Calendar (visibility controlled by Admin) */}
      {canViewCalendar && showCalendar && (
        <DualCalendarWidget
          selectedDate={historyDateFilter}
          eventDates={saleDates}
          onSelectDate={(iso) => {
            setHistoryDateFilter(iso);
            if (iso) setSubTab('history');
          }}
          onClose={() => setShowCalendar(false)}
          title="POS & Live Sales — Nepali (BS) & English (AD) Calendar"
        />
      )}

      {historyDateFilter && subTab === 'history' && (
        <div className="px-4 py-2.5 bg-emerald-50 border border-emerald-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
            <div>
              Showing sales for{' '}
              <strong className="text-blue-800">{formatBSDate(adToBS(historyDateFilter))}</strong>{' '}
              <strong className="text-slate-900">{formatShortDate(historyDateFilter)}</strong>
            </div>
            <span className="text-emerald-700">
              ({filteredSales.length} {filteredSales.length === 1 ? 'invoice' : 'invoices'})
            </span>
          </div>
          <button
            type="button"
            onClick={() => setHistoryDateFilter('')}
            className="font-semibold text-emerald-800 hover:underline"
          >
            Show all dates
          </button>
        </div>
      )}

      {subTab === 'checkout' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start lg:h-[calc(100vh-15.5rem)] lg:min-h-[460px]">
          {/* Left: Product & Repair Pickup Catalog (scrolls independently) */}
          <div className="lg:col-span-7 flex flex-col lg:h-full lg:min-h-0">
            {/* Pinned Search & Category Filters */}
            <div className="shrink-0 space-y-3 pb-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  placeholder="Search retail items or SKU..."
                  className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                {([
                  ['all', 'All'],
                  ['retail', 'Retail'],
                  ['repairs', `Pickups (${readyRepairs.length})`],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setCatalogFilter(key)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      catalogFilter === key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Category & Cascading Subcategory Filters */}
            {catalogFilter !== 'repairs' && mainCategories.length > 0 && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCategoryFilter('All');
                      setSubCategoryFilter('All');
                    }}
                    className={`px-3 py-1 text-xs font-medium rounded-md border transition-colors ${
                      categoryFilter === 'All'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900'
                    }`}
                  >
                    All Categories
                  </button>
                  {mainCategories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setCategoryFilter(cat.id);
                        setSubCategoryFilter('All');
                      }}
                      className={`px-3 py-1 text-xs font-medium rounded-md border transition-colors ${
                        categoryFilter === cat.id
                          ? 'bg-blue-700 text-white border-blue-700'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900'
                      }`}
                    >
                      {cat.name}
                    </button>
                  ))}
                </div>

                {subCategoryFilterRows.map((row, rowIdx) => (
                  <div
                    key={row.parentId}
                    className="flex flex-wrap items-center gap-1.5"
                    style={{ paddingLeft: `${Math.min(rowIdx + 1, 5) * 12}px` }}
                  >
                    <span className="text-[11px] font-medium text-slate-500 mr-0.5 inline-flex items-center gap-1">
                      {rowIdx > 0 && <CornerDownRight className="w-3 h-3 text-slate-400" />}
                      {rowIdx === 0 ? 'Subcategory:' : `${categoryMap[row.parentId]?.name || 'Sub'}:`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSubCategoryFilter(rowIdx === 0 ? 'All' : row.parentId)}
                      className={`px-2.5 py-0.5 text-[11px] font-medium rounded border transition-colors ${
                        row.selectedId === 'All'
                          ? 'bg-slate-800 text-white border-slate-800'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      All
                    </button>
                    {row.options.map((sub) => (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => setSubCategoryFilter(sub.id)}
                        className={`px-2.5 py-0.5 text-[11px] font-medium rounded border transition-colors ${
                          row.selectedId === sub.id
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        {sub.name}
                        {(subCategoriesByParent[sub.id]?.length ?? 0) > 0 && (
                          <span className="ml-1 opacity-75">▸</span>
                        )}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )}
            </div>

            {/* Independently Scrollable Catalog Grid */}
            <div className="lg:flex-1 lg:overflow-y-auto lg:overscroll-contain lg:min-h-0 lg:pr-1.5 space-y-4 pb-2">
            {/* Ready Repair Pickups */}
            {catalogFilter !== 'retail' && readyRepairs.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-emerald-50/70 border-b border-emerald-100 text-xs font-semibold text-emerald-900">
                  Repair Pickups Ready to Invoice
                </div>
                <div className="divide-y divide-slate-100">
                  {readyRepairs.map((r) => {
                    const totalJob =
                      r.partsUsed.reduce((s, p) => s + p.qty * p.unitPrice, 0) + r.laborCharge;
                    const balance = Math.max(0, totalJob - r.deposit);
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => addRepairToCart(r)}
                        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50 transition-colors"
                      >
                        <div>
                          <div className="text-sm font-medium text-slate-900">
                            {r.ticketNo} · {r.deviceModel}
                          </div>
                          <div className="text-xs text-slate-500">
                            {r.customerName} · {r.status}
                            {r.deposit > 0 && ` · Deposit paid ${formatNPR(r.deposit)}`}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-mono text-sm font-semibold text-emerald-700 tabular-nums">
                            {formatNPR(balance)}
                          </div>
                          <div className="text-[11px] text-slate-500">Add to bill</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Retail & Parts Grid */}
            {catalogFilter !== 'repairs' && (
              filteredCatalogProducts.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500 bg-white border border-slate-200 rounded-xl">
                  {catalogSearch.trim()
                    ? `No inventory product matched "${catalogSearch.trim()}".`
                    : 'No products found in this category.'}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {filteredCatalogProducts.map((p) => {
                    const outOfStock = p.stock <= 0;
                    const inCart =
                      cart.find((i) => i.kind === 'product' && i.refId === p.id)?.qty ?? 0;
                    const remaining = Math.max(0, p.stock - inCart);
                    const { fullPath } = getProductCategoryDisplay(p, categoryMap);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        disabled={outOfStock || remaining <= 0}
                        onClick={() => addProductToCart(p.id)}
                        className={`flex flex-col justify-between p-4 text-left bg-white border rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                          inCart > 0
                            ? 'border-emerald-400 hover:border-emerald-500'
                            : 'border-slate-200 hover:border-blue-400'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <div
                            style={!p.image && p.color ? { backgroundColor: p.color } : undefined}
                            className={`w-12 h-12 rounded-lg border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center ${
                              !p.image && p.color ? '' : 'bg-slate-50'
                            }`}
                          >
                            {p.image ? (
                              <img
                                src={p.image}
                                alt={p.name}
                                className="w-full h-full object-contain bg-white"
                              />
                            ) : p.color ? (
                              <span className="sr-only">{p.color}</span>
                            ) : (
                              <Package className="w-5 h-5 text-slate-400" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-900 leading-snug">
                              {p.name}
                            </div>
                            <div className="text-xs text-slate-500 mt-1">
                              <span className="font-mono">{p.sku}</span>
                              {fullPath && (
                                <>
                                  <span className="mx-1.5">·</span>
                                  <span>{fullPath}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 w-full">
                          <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                            {formatNPR(p.sellPrice)}
                          </span>
                          <span
                            className={`text-xs font-mono tabular-nums text-right ${
                              outOfStock
                                ? 'text-red-600'
                                : inCart > 0
                                  ? 'text-emerald-700 font-medium'
                                  : 'text-slate-500'
                            }`}
                          >
                            {outOfStock
                              ? 'Out of stock'
                              : inCart > 0
                                ? `${inCart} in cart · ${remaining} left`
                                : `${p.stock} in stock`}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )
            )}
            </div>
          </div>

          {/* Right: Cart & Payment Terminal / Quick Expense Writer (scrolls independently) */}
          <form
            onSubmit={panelMode === 'expense' ? handleSaveExpense : handleCheckout}
            className="lg:col-span-5 flex flex-col bg-white border border-slate-200 rounded-xl overflow-hidden lg:h-full lg:min-h-0"
          >
            <div className="shrink-0 px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-2 bg-white">
              <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setPanelMode('bill')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    panelMode === 'bill'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Current Bill{cart.length > 0 ? ` (${cart.length})` : ''}
                </button>
                {onAddCashbookEntries && (
                  <button
                    type="button"
                    onClick={() => setPanelMode('expense')}
                    className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      panelMode === 'expense'
                        ? 'bg-rose-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Expense
                  </button>
                )}
              </div>
              {panelMode === 'bill' && cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setCart([]);
                    setSplitAmounts(createEmptySplits());
                  }}
                  className="text-xs text-red-600 hover:underline whitespace-nowrap"
                >
                  Clear cart
                </button>
              )}
              {panelMode === 'expense' && todayExpenses.length > 0 && (
                <span className="text-[11px] font-mono text-rose-700 font-medium whitespace-nowrap">
                  Today: {formatNPR(todayExpenses.reduce((s, e) => s + e.amount, 0))}
                </span>
              )}
            </div>

            {panelMode === 'expense' ? (
              <>
                <div className="lg:flex-1 lg:overflow-y-auto lg:overscroll-contain lg:min-h-0 p-5 space-y-4">
                  {lastLoggedExpense && (
                    <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-lg flex items-start justify-between gap-2">
                      <div className="text-xs text-rose-900 space-y-0.5">
                        <div className="font-semibold">
                          Expense Saved to Cashbook ·{' '}
                          <span className="font-mono">{formatNPR(lastLoggedExpense.amount)}</span>
                        </div>
                        <div className="text-rose-800">
                          {lastLoggedExpense.description}
                        </div>
                        <div className="text-[11px] font-mono text-rose-700">
                          {lastLoggedExpense.methodSummary}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setLastLoggedExpense(null)}
                        aria-label="Dismiss saved expense notice"
                        className="p-1 text-rose-700 hover:bg-rose-100 rounded"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Date (AD &amp; BS)
                    </label>
                    <input
                      type="date"
                      value={expenseDate}
                      onChange={(e) => setExpenseDate(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500"
                    />
                    {expenseDate && (
                      <div className="mt-1.5 flex flex-col leading-tight text-xs font-bold">
                        <span className="text-blue-700">{formatBSDate(adToBS(expenseDate))}</span>
                        <span className="text-slate-900">{formatShortDate(expenseDate)}</span>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Expense Amount (Rs.)
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400">
                        Rs.
                      </span>
                      <AmountInput
                        value={expenseAmount}
                        onValueChange={(val) => {
                          setExpenseAmount(val);
                          if (expenseError) setExpenseError('');
                        }}
                        placeholder="Enter amount (e.g. 250)"
                        className="w-full pl-9 pr-3 py-2 text-sm font-mono font-semibold border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Description / Note
                    </label>
                    <textarea
                      rows={2}
                      value={expenseDescription}
                      onChange={(e) => setExpenseDescription(e.target.value)}
                      placeholder="e.g., Tea & snacks, courier charge, tape, electricity..."
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-rose-500"
                    />
                  </div>

                  <SplitPaymentInput
                    selectedMethods={expenseMethods}
                    onChangeSelected={(m) => {
                      setExpenseMethods(m);
                      if (expenseError) setExpenseError('');
                    }}
                    amounts={expenseSplits}
                    onChangeAmounts={(a) => {
                      setExpenseSplits(a);
                      if (expenseError) setExpenseError('');
                    }}
                    targetTotal={expenseAmount > 0 ? expenseAmount : undefined}
                    label="Paid From"
                  />

                  <div className="border-t border-slate-200 pt-3.5 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-700">Today's Expenses</span>
                      <span className="font-mono text-slate-500">{todayExpenses.length} entries</span>
                    </div>
                    {todayExpenses.length === 0 ? (
                      <div className="py-4 text-center text-xs text-slate-400 bg-slate-50 rounded-lg border border-dashed border-slate-200">
                        No expenses logged today yet.
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                        {todayExpenses.slice(0, 6).map((exp) => (
                          <div key={exp.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs bg-white">
                            <div className="min-w-0">
                              <div className="font-medium text-slate-800 truncate">{exp.description}</div>
                              <div className="text-[11px] text-slate-500">
                                {exp.category} · {exp.method}
                              </div>
                            </div>
                            <div className="font-mono font-semibold text-rose-600 tabular-nums shrink-0">
                              −{formatNPR(exp.amount)}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="shrink-0 border-t border-slate-200 bg-white px-5 py-3 space-y-2">
                  {expenseError && (
                    <p className="text-xs text-red-600 font-medium">{expenseError}</p>
                  )}
                  <button
                    type="submit"
                    className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors"
                  >
                    Save Expense{expenseAmount > 0 ? ` (${formatNPR(expenseAmount)})` : ''}
                  </button>
                  <p className="text-[11px] text-slate-500 text-center">
                    Expenses are saved directly to the Cashbook ledger.
                  </p>
                </div>
              </>
            ) : (
            <>
            <div className="lg:flex-1 lg:overflow-y-auto lg:overscroll-contain lg:min-h-0 p-5 space-y-4">
              {/* Optional Print Receipt banner after sale completion */}
              {lastCompletedSale && (
                <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs text-emerald-900">
                      <div className="font-semibold">
                        Sale Completed · <span className="font-mono">{lastCompletedSale.invoiceNo}</span>
                      </div>
                      <div className="mt-0.5 text-emerald-800">
                        {lastCompletedSale.customerName} ·{' '}
                        <span className="font-mono font-semibold">{formatNPR(lastCompletedSale.total)}</span>
                        {lastCompletedSale.dueAmount > 0 && (
                          <span className="ml-1.5 font-mono text-amber-800 font-medium">
                            (Due {formatNPR(lastCompletedSale.dueAmount)})
                          </span>
                        )}
                      </div>
                      {lastCompletedSale.description && (
                        <div className="mt-0.5 text-emerald-800/90 truncate">
                          {lastCompletedSale.description}
                        </div>
                      )}
                      {lastCompletedSale.cashTendered !== undefined && (
                        <div className="mt-1.5 inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 px-2.5 py-1 bg-white/80 border border-emerald-200 rounded-md font-mono text-xs">
                          <span className="text-slate-600">
                            Given {formatNPR(lastCompletedSale.cashTendered)}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-bold text-emerald-800">
                            Return {formatNPR(lastCompletedSale.changeReturned ?? 0)}
                          </span>
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setLastCompletedSale(null)}
                      aria-label="Dismiss completed sale notice"
                      className="p-1 text-emerald-700 hover:bg-emerald-100 rounded"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openReceiptForSale(lastCompletedSale)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-white border border-emerald-300 hover:bg-emerald-100/60 rounded-md"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Print Receipt (Optional)
                    </button>
                    <button
                      type="button"
                      onClick={() => setLastCompletedSale(null)}
                      className="px-2.5 py-1.5 text-xs font-medium text-emerald-800 hover:underline"
                    >
                      Done
                    </button>
                  </div>
                </div>
              )}

              {/* Customer inputs */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Customer</label>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Phone</label>
                  <input
                    type="text"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="98XXXXXXXX"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {/* Cart Items (inline editable unit price for Admin/Owner only) */}
              <div className="border-y border-slate-200 py-3 min-h-[104px] max-h-[260px] overflow-y-auto space-y-2.5">
                {cart.length === 0 ? (
                  <div className="h-[80px] flex items-center justify-center text-center text-xs text-slate-400 px-3">
                    Select items from the catalog, or enter an amount below
                  </div>
                ) : (
                  <>
                    {cart.map((item, idx) => (
                      <div key={`${item.kind}-${item.refId}`} className="flex items-center justify-between gap-2 text-sm">
                        <div className="min-w-0 flex-1">
                          <div className="font-medium text-slate-900 truncate flex items-center gap-1.5">
                            <span className="truncate">{item.name}</span>
                            {item.refId.startsWith('custom_') && (
                              <span className="text-[10px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded shrink-0">
                                Direct
                              </span>
                            )}
                          </div>
                          {ownerUnlocked ? (
                            <div className="flex items-center gap-1 mt-0.5">
                              <span className="text-[11px] font-mono text-slate-400">Rs.</span>
                              <AmountInput
                                value={item.unitPrice}
                                onValueChange={(val) => updateCartItemPrice(idx, val)}
                                placeholder="0"
                                aria-label={`Price for ${item.name}`}
                                className="w-24 px-1.5 py-0.5 text-xs font-mono text-slate-700 bg-slate-50 border border-slate-200 rounded focus:outline-none focus:ring-1 focus:ring-blue-600 focus:bg-white"
                              />
                              <span className="text-[11px] text-slate-400">each</span>
                            </div>
                          ) : (
                            <div className="text-xs font-mono text-slate-500 mt-0.5">
                              {formatNPR(item.unitPrice)} each
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => updateCartQty(idx, -1)}
                            className="w-6 h-6 flex items-center justify-center rounded border border-slate-200 hover:bg-slate-100"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-6 text-center font-mono text-xs tabular-nums font-medium">
                            {item.qty}
                          </span>
                          {item.kind === 'product' && (
                            <button
                              type="button"
                              onClick={() => updateCartQty(idx, 1)}
                              className="w-6 h-6 flex items-center justify-center rounded border border-slate-200 hover:bg-slate-100"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        <div className="w-20 text-right font-mono font-semibold tabular-nums shrink-0">
                          {formatNPR(item.qty * item.unitPrice)}
                        </div>
                      </div>
                    ))}
                  </>
                )}
              </div>

              {/* Customer Bill Amount & Description / Note */}
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {cart.length > 0 ? 'Additional Amount (Rs., Optional)' : 'Amount (Rs.)'}
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400">
                      Rs.
                    </span>
                    <AmountInput
                      ref={directAmountInputRef}
                      value={customAmount}
                      onValueChange={setCustomAmount}
                      placeholder="Enter amount (e.g. 670)"
                      className="w-full pl-9 pr-3 py-2 text-sm font-mono font-semibold border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Description / Note (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="e.g., Quick screen cleaning, charging port check, custom sale note..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              {/* Discount */}
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Discount (Rs.)</label>
                <AmountInput
                  value={discount}
                  onValueChange={setDiscount}
                  placeholder="0"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              {/* Unified Payment Method, Amount & Cash Given / Change Input */}
              <SplitPaymentInput
                selectedMethods={selectedMethods}
                onChangeSelected={setSelectedMethods}
                amounts={splitAmounts}
                onChangeAmounts={setSplitAmounts}
                targetTotal={total}
                label="Payment Method"
                enableCashChange
              />

              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1.5 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">{formatNPR(subtotal)}</span>
                </div>
                {discount > 0 && (
                  <div className="flex justify-between text-slate-600">
                    <span>Discount</span>
                    <span className="font-mono tabular-nums">-{formatNPR(discount)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-slate-900 text-base pt-1.5 border-t border-slate-200">
                  <span>Grand Total</span>
                  <span className="font-mono tabular-nums">{formatNPR(total)}</span>
                </div>
                <div className="flex justify-between text-xs pt-0.5">
                  <span className="text-slate-600">Paid Now</span>
                  <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                    {formatNPR(paidAmount)}
                  </span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-600">Udhar / Credit Due</span>
                  <span className={`font-mono font-semibold tabular-nums ${dueAmount > 0 ? 'text-amber-700' : 'text-slate-600'}`}>
                    {formatNPR(dueAmount)}
                  </span>
                </div>
                {cashTendered !== undefined && changeToReturn > 0 && (
                  <>
                    <div className="flex justify-between text-xs pt-1 border-t border-dashed border-slate-300">
                      <span className="text-slate-600">Total Given</span>
                      <span className="font-mono text-slate-800 tabular-nums">
                        {formatNPR(cashTendered)}
                      </span>
                    </div>
                    <div className="flex justify-between text-xs font-semibold text-emerald-800">
                      <span>Return to Customer</span>
                      <span className="font-mono tabular-nums">{formatNPR(changeToReturn)}</span>
                    </div>
                  </>
                )}
                {overpaidAmount > 0 && (
                  <div className="flex justify-between text-xs text-red-600 font-medium">
                    <span>Overpaid</span>
                    <span className="font-mono tabular-nums">+{formatNPR(overpaidAmount)}</span>
                  </div>
                )}
              </div>

            </div>

            <div className="shrink-0 border-t border-slate-200 bg-white px-5 py-3 space-y-2">
              {checkoutError && (
                <p className="text-xs text-red-600 font-medium">{checkoutError}</p>
              )}

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="submit"
                  className="flex-1 py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
                >
                  {dueAmount > 0
                    ? `Complete Sale (Udhar ${formatNPR(dueAmount)})`
                    : 'Complete Sale'}
                </button>
                <button
                  type="button"
                  disabled={!canPrintDraft}
                  onClick={handlePrintDraftReceipt}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap"
                >
                  <Printer className="w-4 h-4" />
                  Print Receipt
                </button>
              </div>
              <p className="text-[11px] text-slate-500 text-center">
                Printing a receipt is optional — you can print now or anytime from Live Sales.
              </p>
            </div>
            </>
            )}
          </form>
        </div>
      ) : (
        /* Live Sales History Table */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDueOnly(false)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border ${
                  !dueOnly ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                All Sales
              </button>
              <button
                type="button"
                onClick={() => setDueOnly(true)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border ${
                  dueOnly ? 'bg-amber-600 text-white border-amber-600' : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                Udhar / Due Only ({data.sales.filter((s) => !s.voided && s.dueAmount > 0).length})
              </button>
              <button
                type="button"
                onClick={() => setShowChangeCalc((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                  showChangeCalc
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-white text-emerald-800 border-emerald-200 hover:bg-emerald-50'
                }`}
              >
                <Calculator className="w-3.5 h-3.5" />
                Change Calculator
              </button>
              <button
                type="button"
                onClick={() => focusQuickPriceInput()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Direct Price Sale
              </button>
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Search invoice, customer, item..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {mainCategories.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setHistoryCategoryFilter('All')}
                className={`px-3 py-1 text-xs font-medium rounded-md border transition-colors ${
                  historyCategoryFilter === 'All'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900'
                }`}
              >
                All Categories
              </button>
              {mainCategories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setHistoryCategoryFilter(cat.id)}
                  className={`px-3 py-1 text-xs font-medium rounded-md border transition-colors ${
                    historyCategoryFilter === cat.id
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>
          )}

          {showChangeCalc && (
            <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-emerald-900 mb-1">
                    Bill Total (Rs.)
                  </label>
                  <AmountInput
                    value={calcBillInput}
                    onStringChange={setCalcBillInput}
                    placeholder="e.g. 670"
                    className="w-full px-3 py-2 text-sm font-mono font-semibold bg-white border border-emerald-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-emerald-900 mb-1">
                    Cash Given (Rs.)
                  </label>
                  <AmountInput
                    value={calcGivenInput}
                    onStringChange={setCalcGivenInput}
                    placeholder="e.g. 1000"
                    className="w-full px-3 py-2 text-sm font-mono font-semibold bg-white border border-emerald-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div className="sm:col-span-6">
                  {calcBill > 0 && calcGiven !== null ? (
                    calcShort > 0 ? (
                      <div className="flex items-center justify-between px-4 py-2 bg-amber-50 border border-amber-200 rounded-lg">
                        <span className="text-xs font-semibold text-amber-900">Short by</span>
                        <span className="font-mono text-base font-bold text-amber-800 tabular-nums">
                          {formatNPR(calcShort)}
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between px-4 py-2 bg-emerald-700 text-white rounded-lg">
                        <span className="text-xs font-semibold">
                          {calcReturn === 0 ? 'Exact Cash — No Change' : 'Return to Customer'}
                        </span>
                        <span className="font-mono text-lg font-bold tabular-nums">
                          {formatNPR(calcReturn)}
                        </span>
                      </div>
                    )
                  ) : (
                    <div className="text-xs text-emerald-800/80 py-2.5">
                      Enter bill total and cash given to quickly calculate change to return.
                    </div>
                  )}
                </div>
              </div>
              {calcQuickOptions.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 mt-3">
                  <span className="text-[11px] font-medium text-emerald-800 mr-1">Quick cash:</span>
                  <button
                    type="button"
                    onClick={() => setCalcGivenInput(String(calcBill))}
                    className="px-2.5 py-1 text-[11px] font-mono font-semibold bg-white text-emerald-800 border border-emerald-200 hover:bg-emerald-100 rounded"
                  >
                    Exact ({calcBill})
                  </button>
                  {calcQuickOptions.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setCalcGivenInput(String(amt))}
                      className="px-2.5 py-1 text-[11px] font-mono font-medium bg-white text-slate-700 border border-slate-200 hover:border-emerald-400 rounded"
                    >
                      Rs. {amt.toLocaleString('en-NP')}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setCalcBillInput('');
                      setCalcGivenInput('');
                    }}
                    className="ml-auto text-[11px] font-medium text-slate-600 hover:text-slate-900"
                  >
                    Reset
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {filteredSales.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                No sales records match your filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/80 text-left text-xs text-slate-500">
                      <th className="px-5 py-3 font-medium">Invoice / Date</th>
                      <th className="px-4 py-3 font-medium">Customer</th>
                      <th className="px-4 py-3 font-medium">Description</th>
                      <th className="px-4 py-3 font-medium">Method</th>
                      <th className="px-4 py-3 font-medium text-right">Total</th>
                      <th className="px-4 py-3 font-medium text-right">Paid / Due</th>
                      <th className="px-5 py-3 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredSales.map((s) => (
                      <tr key={s.id} className={s.voided ? 'bg-slate-50 opacity-65' : 'hover:bg-slate-50/70'}>
                        <td className="px-5 py-3">
                          <div className={`font-mono font-semibold ${s.voided ? 'line-through text-slate-500' : 'text-slate-900'}`}>
                            {s.invoiceNo}
                          </div>
                          <div className="text-xs space-y-0.5 mt-0.5">
                            <div className="font-bold text-blue-700 whitespace-nowrap">
                              {formatBSDate(adToBS(s.date))}
                            </div>
                            <div className="font-bold text-slate-800 whitespace-nowrap">
                              {formatShortDate(s.date)}
                              {s.voided && <span className="ml-1.5 text-red-600 font-semibold">· Voided</span>}
                              {s.editedAt && !s.voided && <span className="ml-1.5 text-slate-400 font-normal">· Edited</span>}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-medium text-slate-800">{s.customerName}</div>
                          <div className="text-xs text-slate-500 font-mono">{s.customerPhone || '—'}</div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 max-w-[240px]">
                          {s.description ? (
                            <div className="line-clamp-2" title={s.description}>
                              {s.description}
                            </div>
                          ) : s.items.length > 0 ? (
                            <div className="line-clamp-2 text-slate-400">
                              {s.items.map((i) => `${i.name} ×${i.qty}`).join(', ')}
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-700 text-xs">
                          {s.payments.length > 1 ? (
                            <div className="space-y-0.5">
                              {(() => {
                                const byMethod = new Map<string, number>();
                                for (const p of s.payments) {
                                  byMethod.set(p.method, (byMethod.get(p.method) || 0) + p.amount);
                                }
                                return Array.from(byMethod.entries()).map(([m, amt]) => (
                                  <div key={m} className="whitespace-nowrap">
                                    <span className="font-medium text-slate-800">{m}</span>{' '}
                                    <span className="font-mono tabular-nums text-slate-500">{formatNPR(amt)}</span>
                                  </div>
                                ));
                              })()}
                            </div>
                          ) : (
                            <span className="font-medium whitespace-nowrap">
                              {s.payments[0]?.method || s.paymentMethod}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                          {formatNPR(s.total)}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="font-mono text-xs text-emerald-700 tabular-nums">
                            Paid {formatNPR(s.paidAmount)}
                          </div>
                          {!s.voided && s.dueAmount > 0 && (
                            <div className="font-mono text-xs font-semibold text-amber-700 tabular-nums">
                              Due {formatNPR(s.dueAmount)}
                            </div>
                          )}
                          {s.cashTendered !== undefined && s.cashTendered > 0 && (
                            <div className="font-mono text-[11px] text-slate-500 tabular-nums mt-0.5">
                              Given {formatNPR(s.cashTendered)} ·{' '}
                              <span className={s.changeReturned && s.changeReturned > 0 ? 'text-emerald-700 font-medium' : ''}>
                                {s.changeReturned && s.changeReturned > 0
                                  ? `Return ${formatNPR(s.changeReturned)}`
                                  : 'Exact'}
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {!s.voided && s.dueAmount > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCollectSale(s);
                                  setCollectMethods(['Cash']);
                                  setCollectSplits(createEmptySplits());
                                  setCollectError('');
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-md"
                              >
                                <Banknote className="w-3.5 h-3.5" />
                                Collect Due
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openReceiptForSale(s)}
                              title="Print Receipt"
                              className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-md"
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                            {ownerUnlocked && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setEditSaleTarget(s)}
                                  title="Edit Invoice (Owner)"
                                  aria-label={`Edit invoice ${s.invoiceNo}`}
                                  className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-md"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                {!s.voided && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setVoidTarget(s);
                                      setVoidReason('');
                                    }}
                                    title="Void Invoice (Owner)"
                                    aria-label={`Void invoice ${s.invoiceNo}`}
                                    className="p-1.5 text-amber-700 hover:bg-amber-50 rounded-md"
                                  >
                                    <Ban className="w-4 h-4" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeleteTarget(s);
                                    setDeleteRestoreStock(!s.voided && s.items.some((i) => i.kind === 'product'));
                                    setDeleteRemoveCashbook(true);
                                  }}
                                  title="Delete Invoice Permanently (Owner)"
                                  aria-label={`Delete invoice ${s.invoiceNo}`}
                                  className="p-1.5 text-red-600 hover:bg-red-50 rounded-md"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Collect Due Modal (supports multi-method split) */}
      {collectSale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">Collect Udhar Due</h2>
              <button type="button" onClick={() => setCollectSale(null)} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const splits = getActiveSplits(collectMethods, collectSplits, collectSale.dueAmount);
                const sum = sumSplits(splits);
                if (sum <= 0) {
                  setCollectError('Enter at least Rs. 1 to collect.');
                  return;
                }
                if (sum > collectSale.dueAmount) {
                  setCollectError(`Entered amount exceeds remaining due (${formatNPR(collectSale.dueAmount)}).`);
                  return;
                }
                onCollectDue(collectSale.id, splits);
                setCollectSale(null);
                setCollectError('');
              }}
              className="p-6 space-y-4"
            >
              <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3">
                Invoice <strong className="font-mono text-slate-900">{collectSale.invoiceNo}</strong> · {collectSale.customerName}
                <div className="mt-1">
                  Remaining Due: <strong className="font-mono text-amber-700">{formatNPR(collectSale.dueAmount)}</strong>
                </div>
              </div>

              <SplitPaymentInput
                selectedMethods={collectMethods}
                onChangeSelected={(m) => {
                  setCollectMethods(m);
                  if (collectError) setCollectError('');
                }}
                amounts={collectSplits}
                onChangeAmounts={(a) => {
                  setCollectSplits(a);
                  if (collectError) setCollectError('');
                }}
                targetTotal={collectSale.dueAmount}
                label="Payment Method & Amount Collecting"
              />

              {collectError && <p className="text-xs text-red-600 font-medium">{collectError}</p>}

              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setCollectSale(null)} className="px-4 py-2 text-sm text-slate-700 bg-slate-100 rounded-lg">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg">
                  Record Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Owner Edit Sale Modal */}
      {ownerUnlocked && (
        <EditSaleModal
          sale={editSaleTarget}
          data={data}
          onClose={() => setEditSaleTarget(null)}
          onSave={onEditSale}
        />
      )}

      {/* Owner Void Sale Modal */}
      {voidTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-red-700">Void {voidTarget.invoiceNo}</h2>
              <button type="button" onClick={() => setVoidTarget(null)} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onVoidSale(voidTarget.id, voidReason.trim() || 'Voided by Owner');
                setVoidTarget(null);
              }}
              className="p-6 space-y-4"
            >
              <p className="text-xs text-slate-600 leading-relaxed">
                Voiding marks this invoice cancelled, restores retail product quantities back to stock, and adds a reversal note in the Cashbook and Audit Trail.
              </p>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Reason for Void</label>
                <input
                  type="text"
                  value={voidReason}
                  onChange={(e) => setVoidReason(e.target.value)}
                  placeholder="e.g., Customer returned item"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setVoidTarget(null)} className="px-4 py-2 text-sm text-slate-700 bg-slate-100 rounded-lg">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg">
                  Confirm Void
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Owner Permanent Delete Invoice Modal */}
      {ownerUnlocked && deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-red-700">
                Delete Invoice {deleteTarget.invoiceNo}
              </h2>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onDeleteSale(deleteTarget.id, {
                  restoreStock: deleteRestoreStock,
                  removeCashbook: deleteRemoveCashbook,
                });
                setDeleteTarget(null);
              }}
              className="p-6 space-y-4"
            >
              <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
                <div>
                  Customer: <strong className="text-slate-900">{deleteTarget.customerName}</strong>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <DualDate iso={deleteTarget.date} inline />
                  <span>
                    Total:{' '}
                    <strong className="font-mono text-slate-900">{formatNPR(deleteTarget.total)}</strong>
                  </span>
                </div>
                {deleteTarget.description && (
                  <div className="text-slate-500">Note: {deleteTarget.description}</div>
                )}
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">
                This permanently removes <strong className="font-mono">{deleteTarget.invoiceNo}</strong> from Live Sales. Linked repair tickets (if any) will return to <strong>Ready for Pickup</strong>.
              </p>

              <div className="space-y-2.5 text-xs text-slate-700">
                {!deleteTarget.voided && deleteTarget.items.some((i) => i.kind === 'product') && (
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={deleteRestoreStock}
                      onChange={(e) => setDeleteRestoreStock(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-blue-600"
                    />
                    <span>Restore sold product quantities back to inventory stock</span>
                  </label>
                )}
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={deleteRemoveCashbook}
                    onChange={(e) => setDeleteRemoveCashbook(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-blue-600"
                  />
                  <span>Remove linked Cashbook entries for this invoice</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="px-4 py-2 text-sm text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
                >
                  Delete Permanently
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
