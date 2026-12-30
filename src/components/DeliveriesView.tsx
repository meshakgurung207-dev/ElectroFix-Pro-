import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  Lock,
  MessageCircle,
  PackageCheck,
  Pencil,
  Plus,
  Search,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  DeliveriesData,
  DeliveryItemLine,
  IncomingCondition,
  IncomingDelivery,
  IncomingDeliveryStatus,
  OutgoingDelivery,
  OutgoingDeliveryStatus,
  PaymentMethod,
} from '../types';
import { downloadCSV, formatNPR, genId, todayISO } from '../utils/storage';
import {
  getDeliveryItemsTotal,
  getIncomingExpenseAmount,
  getIncomingItemsAmount,
  getOutgoingIncomeAmount,
  getOutgoingItemsAmount,
} from '../utils/deliveryFinance';
import { AmountInput } from './AmountInput';
import { DeliveriesTrendChart } from './DeliveriesTrendChart';
import { DualDateTime } from './DualDate';
import { NotifyOptions } from './RepairsView';
import { ALL_PAYMENT_METHODS } from './SplitPaymentInput';

type DeliveryTab = 'incoming' | 'outgoing';

const INCOMING_STATUSES: IncomingDeliveryStatus[] = ['Expected', 'Received'];
const OUTGOING_STATUSES: OutgoingDeliveryStatus[] = [
  'Pending',
  'Out for Delivery',
  'Delivered',
  'Returned',
];
const CONDITIONS: IncomingCondition[] = ['Good', 'Damaged', 'Partial / Missing'];

const INCOMING_STATUS_STYLE: Record<IncomingDeliveryStatus, string> = {
  Expected: 'text-amber-700 bg-amber-50 border-amber-200',
  Received: 'text-emerald-700 bg-emerald-50 border-emerald-200',
};

const OUTGOING_STATUS_STYLE: Record<OutgoingDeliveryStatus, string> = {
  Pending: 'text-slate-700 bg-slate-100 border-slate-200',
  'Out for Delivery': 'text-blue-700 bg-blue-50 border-blue-200',
  Delivered: 'text-emerald-700 bg-emerald-50 border-emerald-200',
  Returned: 'text-red-700 bg-red-50 border-red-200',
};

const CONDITION_STYLE: Record<IncomingCondition, string> = {
  Good: 'text-emerald-700 bg-emerald-50 border-emerald-200',
  Damaged: 'text-red-700 bg-red-50 border-red-200',
  'Partial / Missing': 'text-amber-700 bg-amber-50 border-amber-200',
};

function currentLocalDateTimeInput(): string {
  const now = new Date();
  const tzOffset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - tzOffset).toISOString().slice(0, 16);
}

function cleanDeliveryItems(items: DeliveryItemLine[]): DeliveryItemLine[] {
  return items
    .map((item) => ({
      name: item.name.trim(),
      qty: item.qty?.trim() || undefined,
      amount: Number(item.amount) > 0 ? Number(item.amount) : undefined,
    }))
    .filter((item) => item.name.length > 0);
}

function formatDeliveryItemsSummary(items: DeliveryItemLine[]): string {
  return cleanDeliveryItems(items)
    .map((item) => (item.qty ? `${item.name} (${item.qty})` : item.name))
    .join(', ');
}

function getRecordItems(record: {
  items?: DeliveryItemLine[];
  itemsDescription: string;
  itemsAmount?: number;
}): DeliveryItemLine[] {
  if (Array.isArray(record.items) && record.items.length > 0) {
    return record.items.map((item, idx) => ({
      name: item.name,
      qty: item.qty || '',
      amount:
        item.amount !== undefined
          ? item.amount
          : idx === 0 && record.items?.length === 1 && record.itemsAmount
          ? record.itemsAmount
          : 0,
    }));
  }
  if (record.itemsDescription?.trim()) {
    return [{ name: record.itemsDescription.trim(), qty: '', amount: record.itemsAmount || 0 }];
  }
  return [{ name: '', qty: '', amount: 0 }];
}

interface DeliveryItemsEditorProps {
  items: DeliveryItemLine[];
  onChange: (next: DeliveryItemLine[]) => void;
  placeholder: string;
  amountLabel?: string;
}

const DeliveryItemsEditor: React.FC<DeliveryItemsEditorProps> = ({
  items,
  onChange,
  placeholder,
  amountLabel = 'Amount (Rs.)',
}) => {
  const handleUpdate = (index: number, patch: Partial<DeliveryItemLine>) => {
    onChange(items.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  const handleAdd = () => {
    onChange([...items, { name: '', qty: '', amount: 0 }]);
  };

  const handleRemove = (index: number) => {
    if (items.length <= 1) return;
    onChange(items.filter((_, i) => i !== index));
  };

  const itemsTotal = getDeliveryItemsTotal(items);

  return (
    <div className="sm:col-span-2 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="block text-xs font-medium text-slate-700">
          Items / Description *{' '}
          <span className="text-[11px] font-normal text-slate-500">
            ({items.length} {items.length === 1 ? 'item' : 'items'} · does not change Inventory &amp; Stock)
          </span>
        </label>
        <button
          type="button"
          onClick={handleAdd}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Item
        </button>
      </div>

      <div className="space-y-2">
        {items.map((item, idx) => (
          <div key={idx} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <span className="w-6 h-8 flex items-center justify-center text-xs font-mono font-semibold text-slate-500 bg-slate-100 rounded-md shrink-0">
              {idx + 1}
            </span>
            <input
              required={idx === 0}
              type="text"
              value={item.name}
              onChange={(e) => handleUpdate(idx, { name: e.target.value })}
              placeholder={idx === 0 ? placeholder : 'Another item / part description...'}
              className="flex-1 min-w-[160px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <input
              type="text"
              value={item.qty || ''}
              onChange={(e) => handleUpdate(idx, { qty: e.target.value })}
              placeholder="Qty (2 pcs)"
              className="w-24 sm:w-28 px-2.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 shrink-0"
            />
            <div className="w-28 sm:w-32 shrink-0">
              <AmountInput
                value={Number(item.amount) || 0}
                onValueChange={(val) => handleUpdate(idx, { amount: val })}
                placeholder={amountLabel}
                aria-label={`${amountLabel} for item ${idx + 1}`}
                className="w-full px-2.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            {items.length > 1 && (
              <button
                type="button"
                onClick={() => handleRemove(idx)}
                title="Remove item"
                aria-label={`Remove item ${idx + 1}`}
                className="p-2 text-red-600 hover:bg-red-50 border border-slate-200 rounded-lg transition-colors shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ))}
      </div>

      {itemsTotal > 0 && (
        <div className="flex items-center justify-end text-xs font-medium text-slate-600 pt-0.5">
          <span>Items Subtotal:</span>
          <span className="ml-1.5 font-mono font-bold text-slate-900 tabular-nums">
            {formatNPR(itemsTotal)}
          </span>
        </div>
      )}
    </div>
  );
};

interface DeliveriesViewProps {
  deliveries: DeliveriesData;
  shopName: string;
  shopAddress: string;
  shopPhone: string;
  ownerUnlocked: boolean;
  onSaveIncoming: (record: IncomingDelivery, isNew: boolean) => void;
  onUpdateIncomingStatus: (id: string, status: IncomingDeliveryStatus) => void;
  onDeleteIncoming: (id: string) => void;
  onSaveOutgoing: (record: OutgoingDelivery, isNew: boolean) => void;
  onUpdateOutgoingStatus: (id: string, status: OutgoingDeliveryStatus) => void;
  onDeleteOutgoing: (id: string) => void;
  onNotify: (
    customerName: string,
    phone: string,
    message: string,
    options?: NotifyOptions
  ) => void;
  onRequestUnlock: () => void;
  onToast: (message: string) => void;
}

export const DeliveriesView: React.FC<DeliveriesViewProps> = ({
  deliveries,
  shopName,
  shopAddress,
  shopPhone,
  ownerUnlocked,
  onSaveIncoming,
  onUpdateIncomingStatus,
  onDeleteIncoming,
  onSaveOutgoing,
  onUpdateOutgoingStatus,
  onDeleteOutgoing,
  onNotify,
  onRequestUnlock,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<DeliveryTab>('incoming');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('All');

  // Incoming modal state
  const [inModalOpen, setInModalOpen] = useState(false);
  const [editingIn, setEditingIn] = useState<IncomingDelivery | null>(null);
  const [inDateTime, setInDateTime] = useState(currentLocalDateTimeInput);
  const [inFromName, setInFromName] = useState('');
  const [inFromPhone, setInFromPhone] = useState('');
  const [inItems, setInItems] = useState<DeliveryItemLine[]>([{ name: '', qty: '', amount: 0 }]);
  const [inQuantity, setInQuantity] = useState('');
  const [inTracking, setInTracking] = useState('');
  const [inCondition, setInCondition] = useState<IncomingCondition>('Good');
  const [inCharge, setInCharge] = useState<number>(0);
  const [inChargePaid, setInChargePaid] = useState<'Yes' | 'No'>('No');
  const [inPaymentPaid, setInPaymentPaid] = useState<'Yes' | 'No'>('Yes');
  const [inPaymentMethod, setInPaymentMethod] = useState<PaymentMethod>('Cash');
  const [inReceivedBy, setInReceivedBy] = useState('');
  const [inStatus, setInStatus] = useState<IncomingDeliveryStatus>('Expected');
  const [inNotes, setInNotes] = useState('');

  // Outgoing modal state
  const [outModalOpen, setOutModalOpen] = useState(false);
  const [editingOut, setEditingOut] = useState<OutgoingDelivery | null>(null);
  const [outDateTime, setOutDateTime] = useState(currentLocalDateTimeInput);
  const [outToName, setOutToName] = useState('');
  const [outToPhone, setOutToPhone] = useState('');
  const [outItems, setOutItems] = useState<DeliveryItemLine[]>([{ name: '', qty: '', amount: 0 }]);
  const [outDeliveredBy, setOutDeliveredBy] = useState('');
  const [outTracking, setOutTracking] = useState('');
  const [outCharge, setOutCharge] = useState<number>(0);
  const [outCod, setOutCod] = useState<number>(0);
  const [outPaymentReceived, setOutPaymentReceived] = useState<'Yes' | 'No'>('Yes');
  const [outPaymentMethod, setOutPaymentMethod] = useState<PaymentMethod>('Cash');
  const [outHandedTo, setOutHandedTo] = useState('Self');
  const [outStatus, setOutStatus] = useState<OutgoingDeliveryStatus>('Pending');
  const [outNotes, setOutNotes] = useState('');

  // Custom delete confirmation modal state (never alert/confirm)
  const [deleteTarget, setDeleteTarget] = useState<{
    tab: DeliveryTab;
    id: string;
    label: string;
  } | null>(null);

  const today = todayISO();

  const kpis = useMemo(() => {
    const expectedIncoming = deliveries.incoming.filter(
      (d) => d.status !== 'Received'
    ).length;
    const receivedToday = deliveries.incoming.filter(
      (d) => d.status === 'Received' && d.dateTime.slice(0, 10) === today
    ).length;
    const outForDelivery = deliveries.outgoing.filter(
      (d) => d.status === 'Out for Delivery'
    ).length;
    const deliveredToday = deliveries.outgoing.filter(
      (d) => d.status === 'Delivered' && d.dateTime.slice(0, 10) === today
    ).length;
    const totalIncomingExpense = deliveries.incoming.reduce(
      (sum, d) => sum + getIncomingExpenseAmount(d),
      0
    );
    const totalOutgoingIncome = deliveries.outgoing.reduce(
      (sum, d) => sum + getOutgoingIncomeAmount(d),
      0
    );
    return {
      expectedIncoming,
      receivedToday,
      outForDelivery,
      deliveredToday,
      totalIncomingExpense,
      totalOutgoingIncome,
      netDeliveryCashflow: totalOutgoingIncome - totalIncomingExpense,
    };
  }, [deliveries.incoming, deliveries.outgoing, today]);

  const filteredIncoming = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...deliveries.incoming]
      .filter((d) => (statusFilter === 'All' ? true : d.status === statusFilter))
      .filter((d) => {
        if (!q) return true;
        return (
          d.fromName.toLowerCase().includes(q) ||
          d.fromPhone.toLowerCase().includes(q) ||
          d.itemsDescription.toLowerCase().includes(q) ||
          (d.items || []).some(
            (item) =>
              item.name.toLowerCase().includes(q) ||
              (item.qty || '').toLowerCase().includes(q)
          ) ||
          (d.trackingNo || '').toLowerCase().includes(q) ||
          d.receivedBy.toLowerCase().includes(q) ||
          d.notes.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.dateTime.localeCompare(a.dateTime));
  }, [deliveries.incoming, search, statusFilter]);

  const filteredOutgoing = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...deliveries.outgoing]
      .filter((d) => (statusFilter === 'All' ? true : d.status === statusFilter))
      .filter((d) => {
        if (!q) return true;
        return (
          d.toName.toLowerCase().includes(q) ||
          d.toPhone.toLowerCase().includes(q) ||
          d.itemsDescription.toLowerCase().includes(q) ||
          (d.items || []).some(
            (item) =>
              item.name.toLowerCase().includes(q) ||
              (item.qty || '').toLowerCase().includes(q)
          ) ||
          (d.trackingNo || '').toLowerCase().includes(q) ||
          d.deliveredBy.toLowerCase().includes(q) ||
          d.handedTo.toLowerCase().includes(q) ||
          d.notes.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.dateTime.localeCompare(a.dateTime));
  }, [deliveries.outgoing, search, statusFilter]);

  const switchTab = (tab: DeliveryTab) => {
    setActiveTab(tab);
    setStatusFilter('All');
  };

  // --- Incoming Modal Openers & Submit ---
  const openNewIncoming = () => {
    setEditingIn(null);
    setInDateTime(currentLocalDateTimeInput());
    setInFromName('');
    setInFromPhone('');
    setInItems([{ name: '', qty: '', amount: 0 }]);
    setInQuantity('');
    setInTracking('');
    setInCondition('Good');
    setInCharge(0);
    setInChargePaid('No');
    setInPaymentPaid('Yes');
    setInPaymentMethod('Cash');
    setInReceivedBy('');
    setInStatus('Expected');
    setInNotes('');
    setInModalOpen(true);
  };

  const openEditIncoming = (d: IncomingDelivery) => {
    if (!ownerUnlocked) {
      onRequestUnlock();
      return;
    }
    setEditingIn(d);
    setInDateTime(d.dateTime.slice(0, 16) || currentLocalDateTimeInput());
    setInFromName(d.fromName);
    setInFromPhone(d.fromPhone);
    setInItems(getRecordItems(d));
    setInQuantity(d.quantityPackages);
    setInTracking(d.trackingNo || '');
    setInCondition(d.condition);
    setInCharge(d.deliveryCharge || 0);
    setInChargePaid(d.chargePaid);
    setInPaymentPaid(d.paymentPaid ?? 'Yes');
    setInPaymentMethod(d.paymentMethod ?? 'Cash');
    setInReceivedBy(d.receivedBy);
    setInStatus(d.status);
    setInNotes(d.notes);
    setInModalOpen(true);
  };

  const handleSubmitIncoming = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingIn && !ownerUnlocked) {
      onRequestUnlock();
      return;
    }
    const cleanedItems = cleanDeliveryItems(inItems);
    const itemsSummary = formatDeliveryItemsSummary(cleanedItems);
    const itemsTotal = getDeliveryItemsTotal(cleanedItems);
    if (!inFromName.trim() || cleanedItems.length === 0) return;
    const now = new Date().toISOString();
    const record: IncomingDelivery = editingIn
      ? {
          ...editingIn,
          dateTime: inDateTime || currentLocalDateTimeInput(),
          fromName: inFromName.trim(),
          fromPhone: inFromPhone.trim(),
          itemsDescription: itemsSummary,
          items: cleanedItems,
          itemsAmount: itemsTotal > 0 ? itemsTotal : undefined,
          quantityPackages: inQuantity.trim(),
          trackingNo: inTracking.trim() || undefined,
          condition: inCondition,
          deliveryCharge: Number(inCharge || 0) > 0 ? Number(inCharge) : undefined,
          chargePaid: inChargePaid,
          paymentPaid: inPaymentPaid,
          paymentMethod: inPaymentMethod,
          receivedBy: inReceivedBy.trim(),
          status: inStatus,
          notes: inNotes.trim(),
          updatedAt: now,
        }
      : {
          id: genId('dlv_in'),
          dateTime: inDateTime || currentLocalDateTimeInput(),
          fromName: inFromName.trim(),
          fromPhone: inFromPhone.trim(),
          itemsDescription: itemsSummary,
          items: cleanedItems,
          itemsAmount: itemsTotal > 0 ? itemsTotal : undefined,
          quantityPackages: inQuantity.trim(),
          trackingNo: inTracking.trim() || undefined,
          condition: inCondition,
          deliveryCharge: Number(inCharge || 0) > 0 ? Number(inCharge) : undefined,
          chargePaid: inChargePaid,
          paymentPaid: inPaymentPaid,
          paymentMethod: inPaymentMethod,
          receivedBy: inReceivedBy.trim(),
          status: inStatus,
          notes: inNotes.trim(),
          createdAt: now,
          updatedAt: now,
        };
    onSaveIncoming(record, !editingIn);
    setInModalOpen(false);
  };

  // --- Outgoing Modal Openers & Submit ---
  const openNewOutgoing = () => {
    setEditingOut(null);
    setOutDateTime(currentLocalDateTimeInput());
    setOutToName('');
    setOutToPhone('');
    setOutItems([{ name: '', qty: '', amount: 0 }]);
    setOutDeliveredBy('');
    setOutTracking('');
    setOutCharge(0);
    setOutCod(0);
    setOutPaymentReceived('Yes');
    setOutPaymentMethod('Cash');
    setOutHandedTo('Self');
    setOutStatus('Pending');
    setOutNotes('');
    setOutModalOpen(true);
  };

  const openEditOutgoing = (d: OutgoingDelivery) => {
    if (!ownerUnlocked) {
      onRequestUnlock();
      return;
    }
    setEditingOut(d);
    setOutDateTime(d.dateTime.slice(0, 16) || currentLocalDateTimeInput());
    setOutToName(d.toName);
    setOutToPhone(d.toPhone);
    setOutItems(getRecordItems(d));
    setOutDeliveredBy(d.deliveredBy);
    setOutTracking(d.trackingNo || '');
    setOutCharge(d.deliveryCharge || 0);
    setOutCod(d.codAmount || 0);
    setOutPaymentReceived(d.paymentReceived ?? 'Yes');
    setOutPaymentMethod(d.paymentMethod ?? 'Cash');
    setOutHandedTo(d.handedTo);
    setOutStatus(d.status);
    setOutNotes(d.notes);
    setOutModalOpen(true);
  };

  const handleSubmitOutgoing = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingOut && !ownerUnlocked) {
      onRequestUnlock();
      return;
    }
    const cleanedItems = cleanDeliveryItems(outItems);
    const itemsSummary = formatDeliveryItemsSummary(cleanedItems);
    const itemsTotal = getDeliveryItemsTotal(cleanedItems);
    if (!outToName.trim() || cleanedItems.length === 0) return;
    const now = new Date().toISOString();
    const record: OutgoingDelivery = editingOut
      ? {
          ...editingOut,
          dateTime: outDateTime || currentLocalDateTimeInput(),
          toName: outToName.trim(),
          toPhone: outToPhone.trim(),
          itemsDescription: itemsSummary,
          items: cleanedItems,
          itemsAmount: itemsTotal > 0 ? itemsTotal : undefined,
          deliveredBy: outDeliveredBy.trim(),
          trackingNo: outTracking.trim() || undefined,
          deliveryCharge: Number(outCharge || 0) > 0 ? Number(outCharge) : undefined,
          codAmount: Number(outCod || 0) > 0 ? Number(outCod) : undefined,
          paymentReceived: outStatus === 'Returned' ? 'No' : outPaymentReceived,
          paymentMethod: outPaymentMethod,
          handedTo: outHandedTo.trim(),
          status: outStatus,
          notes: outNotes.trim(),
          updatedAt: now,
        }
      : {
          id: genId('dlv_out'),
          dateTime: outDateTime || currentLocalDateTimeInput(),
          toName: outToName.trim(),
          toPhone: outToPhone.trim(),
          itemsDescription: itemsSummary,
          items: cleanedItems,
          itemsAmount: itemsTotal > 0 ? itemsTotal : undefined,
          deliveredBy: outDeliveredBy.trim(),
          trackingNo: outTracking.trim() || undefined,
          deliveryCharge: Number(outCharge || 0) > 0 ? Number(outCharge) : undefined,
          codAmount: Number(outCod || 0) > 0 ? Number(outCod) : undefined,
          paymentReceived: outStatus === 'Returned' ? 'No' : outPaymentReceived,
          paymentMethod: outPaymentMethod,
          handedTo: outHandedTo.trim(),
          status: outStatus,
          notes: outNotes.trim(),
          createdAt: now,
          updatedAt: now,
        };
    onSaveOutgoing(record, !editingOut);
    setOutModalOpen(false);
  };

  // --- WhatsApp Outgoing Notify ---
  const triggerOutgoingWhatsApp = (d: OutgoingDelivery) => {
    const shop = shopName || 'Rana Mobile Center';
    const addr = shopAddress || 'Kohalpur-11, Banke';
    const tel = shopPhone || '9848175144';
    const codVal = d.codAmount ?? 0;
    const chargeVal = d.deliveryCharge ?? 0;

    const statusNp: Record<OutgoingDeliveryStatus, string> = {
      Pending: 'पर्खाइमा (Pending)',
      'Out for Delivery': 'डेलिभरीको लागि निस्किएको (Out for Delivery)',
      Delivered: 'डेलिभरी सम्पन्न (Delivered)',
      Returned: 'फिर्ता भएको (Returned)',
    };

    const itemsList =
      d.items && d.items.length > 1
        ? d.items
            .map((it, idx) => `  ${idx + 1}. ${it.name}${it.qty ? ` (${it.qty})` : ''}`)
            .join('\n')
        : '';

    const nepaliMessage = [
      `नमस्ते ${d.toName},`,
      `${shop} बाट डेलिभरी जानकारी:`,
      d.trackingNo ? `ट्र्याकिङ / स्लिप नं.: ${d.trackingNo}` : '',
      itemsList ? `सामानहरू:\n${itemsList}` : `सामान: ${d.itemsDescription}`,
      `अवस्था: ${statusNp[d.status]}`,
      d.deliveredBy ? `डेलिभरी गर्ने: ${d.deliveredBy}` : '',
      codVal > 0 ? `COD रकम: ${formatNPR(codVal)}` : '',
      chargeVal > 0 ? `डेलिभरी शुल्क: ${formatNPR(chargeVal)}` : '',
      d.handedTo && d.status === 'Delivered' ? `बुझ्ने व्यक्ति: ${d.handedTo}` : '',
      `धन्यवाद! ${addr} · सम्पर्क: ${tel}`,
    ]
      .filter(Boolean)
      .join('\n');

    const englishMessage = [
      `Namaste ${d.toName},`,
      `Delivery update from ${shop}:`,
      d.trackingNo ? `Slip / Tracking No.: ${d.trackingNo}` : '',
      itemsList ? `Items:\n${itemsList}` : `Items: ${d.itemsDescription}`,
      `Status: ${d.status}`,
      d.deliveredBy ? `Delivered By: ${d.deliveredBy}` : '',
      codVal > 0 ? `COD Amount: ${formatNPR(codVal)}` : '',
      chargeVal > 0 ? `Delivery Charge: ${formatNPR(chargeVal)}` : '',
      d.handedTo && d.status === 'Delivered' ? `Handed To: ${d.handedTo}` : '',
      `Thank you! ${addr} · Tel: ${tel}`,
    ]
      .filter(Boolean)
      .join('\n');

    onNotify(d.toName, d.toPhone, englishMessage, {
      nepaliMessage,
      englishMessage,
      defaultLanguage: 'en',
      preferredChannel: 'whatsapp',
    });
  };

  // --- Export CSV for active tab ---
  const handleExportCSV = () => {
    if (activeTab === 'incoming') {
      const headers = [
        'Date & Time',
        'From Name',
        'From Phone',
        'Items / Description',
        'Items Amount (Rs.)',
        'Quantity / Packages',
        'Tracking / Bill No.',
        'Condition',
        'Delivery Charge (Rs.)',
        'Charge Paid',
        'Items Paid',
        'Payment Method',
        'Total Expense (Rs.)',
        'Received By',
        'Status',
        'Notes',
      ];
      const rows = filteredIncoming.map((d) => [
        d.dateTime.replace('T', ' '),
        d.fromName,
        d.fromPhone,
        d.itemsDescription,
        getIncomingItemsAmount(d),
        d.quantityPackages,
        d.trackingNo || '',
        d.condition,
        d.deliveryCharge ?? 0,
        d.chargePaid,
        d.paymentPaid ?? 'Yes',
        d.paymentMethod ?? 'Cash',
        getIncomingExpenseAmount(d),
        d.receivedBy,
        d.status,
        d.notes,
      ]);
      downloadCSV(`deliveries_incoming_${todayISO()}.csv`, headers, rows);
      onToast('Incoming deliveries CSV downloaded.');
    } else {
      const headers = [
        'Date & Time',
        'To Name',
        'To Phone',
        'Items / Description',
        'Items Amount (Rs.)',
        'Delivered By',
        'Tracking / Slip No.',
        'Delivery Charge (Rs.)',
        'COD Amount (Rs.)',
        'Payment Collected',
        'Payment Method',
        'Total Income (Rs.)',
        'Handed To',
        'Status',
        'Notes',
      ];
      const rows = filteredOutgoing.map((d) => [
        d.dateTime.replace('T', ' '),
        d.toName,
        d.toPhone,
        d.itemsDescription,
        getOutgoingItemsAmount(d),
        d.deliveredBy,
        d.trackingNo || '',
        d.deliveryCharge ?? 0,
        d.codAmount ?? 0,
        d.status === 'Returned' ? 'No' : d.paymentReceived ?? 'Yes',
        d.paymentMethod ?? 'Cash',
        getOutgoingIncomeAmount(d),
        d.handedTo,
        d.status,
        d.notes,
      ]);
      downloadCSV(`deliveries_outgoing_${todayISO()}.csv`, headers, rows);
      onToast('Outgoing deliveries CSV downloaded.');
    }
  };

  const activeStatusOptions =
    activeTab === 'incoming' ? INCOMING_STATUSES : OUTGOING_STATUSES;
  const activeCount =
    activeTab === 'incoming' ? filteredIncoming.length : filteredOutgoing.length;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Deliveries Logbook
            </h1>
            {!ownerUnlocked && (
              <button
                type="button"
                onClick={onRequestUnlock}
                title="Edit & Delete require Owner / Admin mode"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-md transition-colors"
              >
                <Lock className="w-3 h-3" />
                Locked (Staff)
              </button>
            )}
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Items delivered to/by shop do not add to or deduct from Inventory &amp; Stock · Delivery amounts calculate into Cashbook Income &amp; Expenses
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={activeCount === 0}
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={activeTab === 'incoming' ? openNewIncoming : openNewOutgoing}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {activeTab === 'incoming' ? 'Log Incoming' : 'Log Outgoing'}
          </button>
        </div>
      </div>

      {/* Top Summary Strip (4 KPI Cards) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Expected Incoming</span>
            <ArrowDownLeft className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {kpis.expectedIncoming}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Awaiting arrival at shop
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Received Today</span>
            <PackageCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
            {kpis.receivedToday}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Incoming marked Received today
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Out for Delivery</span>
            <Truck className="w-4 h-4 text-blue-600" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-blue-700 tabular-nums">
            {kpis.outForDelivery}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Currently in transit
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Delivered Today</span>
            <ArrowUpRight className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {kpis.deliveredToday}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Outgoing marked Delivered today
          </div>
        </div>
      </div>

      {/* Delivery Income & Expenses Summary (Cashbook Synced) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="px-5 py-3.5">
          <div className="text-xs font-medium text-slate-500">
            Delivery Income (Outgoing)
          </div>
          <div className="mt-1 font-mono text-lg font-semibold text-emerald-700 tabular-nums">
            +{formatNPR(kpis.totalOutgoingIncome)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Synced to Cashbook &amp; Total Income
          </div>
        </div>
        <div className="px-5 py-3.5">
          <div className="text-xs font-medium text-slate-500">
            Delivery Expenses (Incoming)
          </div>
          <div className="mt-1 font-mono text-lg font-semibold text-red-600 tabular-nums">
            −{formatNPR(kpis.totalIncomingExpense)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Synced to Cashbook &amp; Total Expenses
          </div>
        </div>
        <div className="px-5 py-3.5">
          <div className="text-xs font-medium text-slate-500">
            Net Delivery Balance (In − Out)
          </div>
          <div
            className={`mt-1 font-mono text-lg font-bold tabular-nums ${
              kpis.netDeliveryCashflow < 0 ? 'text-red-600' : 'text-slate-900'
            }`}
          >
            {kpis.netDeliveryCashflow >= 0 ? '+' : '−'}
            {formatNPR(Math.abs(kpis.netDeliveryCashflow))}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Inventory &amp; Stock remains unchanged
          </div>
        </div>
      </div>

      {/* Tabs + Search + Status Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-2 p-1.5 bg-slate-100 border border-slate-200 rounded-xl">
          <button
            type="button"
            onClick={() => switchTab('incoming')}
            className={`inline-flex items-center gap-2 px-4 sm:px-5 py-2.5 text-sm sm:text-base font-bold rounded-lg border transition-colors whitespace-nowrap ${
              activeTab === 'incoming'
                ? 'bg-amber-600 text-white border-amber-700 shadow-sm'
                : 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100'
            }`}
          >
            <ArrowDownLeft
              className={`w-4 h-4 sm:w-5 sm:h-5 shrink-0 ${
                activeTab === 'incoming' ? 'text-white' : 'text-amber-600'
              }`}
            />
            <span>Incoming (Delivered to Shop)</span>
            <span
              className={`font-mono text-xs sm:text-sm px-2 py-0.5 rounded-md tabular-nums ${
                activeTab === 'incoming'
                  ? 'bg-amber-800/60 text-white'
                  : 'bg-amber-200/70 text-amber-900'
              }`}
            >
              {deliveries.incoming.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => switchTab('outgoing')}
            className={`inline-flex items-center gap-2 px-4 sm:px-5 py-2.5 text-sm sm:text-base font-bold rounded-lg border transition-colors whitespace-nowrap ${
              activeTab === 'outgoing'
                ? 'bg-blue-700 text-white border-blue-800 shadow-sm'
                : 'bg-blue-50 text-blue-900 border-blue-200 hover:bg-blue-100'
            }`}
          >
            <ArrowUpRight
              className={`w-4 h-4 sm:w-5 sm:h-5 shrink-0 ${
                activeTab === 'outgoing' ? 'text-white' : 'text-blue-600'
              }`}
            />
            <span>Outgoing (Delivered by Shop)</span>
            <span
              className={`font-mono text-xs sm:text-sm px-2 py-0.5 rounded-md tabular-nums ${
                activeTab === 'outgoing'
                  ? 'bg-blue-900/60 text-white'
                  : 'bg-blue-200/70 text-blue-900'
              }`}
            >
              {deliveries.outgoing.length}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="All">All Statuses</option>
            {activeStatusOptions.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <div className="relative flex-1 sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, phone, items, tracking..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>
      </div>

      {/* Tab A: Incoming Table */}
      {activeTab === 'incoming' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {filteredIncoming.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm text-slate-500">
                No incoming deliveries match your filter.
              </p>
              <button
                type="button"
                onClick={openNewIncoming}
                className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Log Incoming Delivery
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-left text-xs text-slate-500">
                    <th className="px-4 py-3 font-medium">Date &amp; Time</th>
                    <th className="px-4 py-3 font-medium">From / Tracking</th>
                    <th className="px-4 py-3 font-medium">Items &amp; Packages</th>
                    <th className="px-4 py-3 font-medium">Condition / Charge</th>
                    <th className="px-4 py-3 font-medium">Received By</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredIncoming.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-3.5 align-top whitespace-nowrap">
                        <DualDateTime iso={d.dateTime} />
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <div className="font-semibold text-slate-900">{d.fromName}</div>
                        {d.fromPhone && (
                          <div className="text-xs font-mono text-slate-500">{d.fromPhone}</div>
                        )}
                        {d.trackingNo && (
                          <div className="text-[11px] font-mono text-blue-700 mt-0.5">
                            Bill/Track: {d.trackingNo}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 align-top max-w-[300px]">
                        {d.items && d.items.length > 1 ? (
                          <ul className="space-y-0.5 text-slate-800">
                            {d.items.map((item, idx) => (
                              <li key={idx} className="text-xs leading-snug">
                                <span className="font-mono text-slate-400 mr-1">{idx + 1}.</span>
                                <span>{item.name}</span>
                                {item.qty && (
                                  <span className="ml-1 text-[11px] font-medium text-slate-500">
                                    ({item.qty})
                                  </span>
                                )}
                                {item.amount && item.amount > 0 && (
                                  <span className="ml-1.5 font-mono text-[11px] font-semibold text-slate-700">
                                    — {formatNPR(item.amount)}
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <div className="text-slate-800">
                            <span>{d.itemsDescription}</span>
                            {getIncomingItemsAmount(d) > 0 && (
                              <span className="ml-1.5 font-mono text-xs font-semibold text-slate-700">
                                — {formatNPR(getIncomingItemsAmount(d))}
                              </span>
                            )}
                          </div>
                        )}
                        {d.quantityPackages && (
                          <div className="text-xs font-medium text-slate-500 mt-1">
                            Packages: {d.quantityPackages}
                          </div>
                        )}
                        {d.notes && (
                          <div className="text-xs text-slate-500 mt-0.5 line-clamp-2" title={d.notes}>
                            {d.notes}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 align-top whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 text-[11px] font-semibold rounded border ${CONDITION_STYLE[d.condition]}`}
                        >
                          {d.condition}
                        </span>
                        <div className="text-xs font-mono text-slate-700 mt-1">
                          {d.deliveryCharge && d.deliveryCharge > 0
                            ? `Fee: ${formatNPR(d.deliveryCharge)} · Paid: ${d.chargePaid}`
                            : `Fee Paid: ${d.chargePaid}`}
                        </div>
                        {getIncomingExpenseAmount(d) > 0 ? (
                          <div className="text-xs font-mono font-semibold text-red-600 mt-0.5 tabular-nums">
                            Expense: −{formatNPR(getIncomingExpenseAmount(d))} ({d.paymentMethod || 'Cash'})
                          </div>
                        ) : (
                          getIncomingItemsAmount(d) > 0 && (
                            <div className="text-[11px] text-amber-700 mt-0.5">
                              Unpaid ({formatNPR(getIncomingItemsAmount(d))})
                            </div>
                          )
                        )}
                      </td>
                      <td className="px-4 py-3.5 align-top whitespace-nowrap text-xs text-slate-700">
                        {d.receivedBy || '—'}
                      </td>
                      <td className="px-4 py-3.5 align-top whitespace-nowrap">
                        <select
                          value={d.status}
                          onChange={(e) =>
                            onUpdateIncomingStatus(d.id, e.target.value as IncomingDeliveryStatus)
                          }
                          aria-label={`Status for ${d.fromName}`}
                          className={`text-xs font-semibold px-2.5 py-1.5 rounded-md border focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer ${INCOMING_STATUS_STYLE[d.status]}`}
                        >
                          {INCOMING_STATUSES.map((st) => (
                            <option key={st} value={st} className="bg-white text-slate-900">
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3.5 align-top text-right whitespace-nowrap">
                        {ownerUnlocked ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditIncoming(d)}
                              title="Edit Record (Owner)"
                              className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-md transition-colors"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteTarget({
                                  tab: 'incoming',
                                  id: d.id,
                                  label: `${d.fromName} — ${d.itemsDescription}`,
                                })
                              }
                              title="Delete Record (Owner)"
                              className="p-1.5 text-red-600 hover:bg-red-50 rounded-md transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={onRequestUnlock}
                            title="Locked — Unlock Owner Mode to Edit or Delete"
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-400 hover:text-amber-700 hover:bg-amber-50 rounded-md transition-colors"
                          >
                            <Lock className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab B: Outgoing Table */}
      {activeTab === 'outgoing' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {filteredOutgoing.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm text-slate-500">
                No outgoing deliveries match your filter.
              </p>
              <button
                type="button"
                onClick={openNewOutgoing}
                className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Log Outgoing Delivery
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-left text-xs text-slate-500">
                    <th className="px-4 py-3 font-medium">Date &amp; Time</th>
                    <th className="px-4 py-3 font-medium">To / Slip No.</th>
                    <th className="px-4 py-3 font-medium">Items / Description</th>
                    <th className="px-4 py-3 font-medium">Rider / Handed To</th>
                    <th className="px-4 py-3 font-medium text-right">COD / Charge</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredOutgoing.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-3.5 align-top whitespace-nowrap">
                        <DualDateTime iso={d.dateTime} />
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <div className="font-semibold text-slate-900">{d.toName}</div>
                        {d.toPhone && (
                          <div className="text-xs font-mono text-slate-500">{d.toPhone}</div>
                        )}
                        {d.trackingNo && (
                          <div className="text-[11px] font-mono text-blue-700 mt-0.5">
                            Slip/Track: {d.trackingNo}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 align-top max-w-[300px]">
                        {d.items && d.items.length > 1 ? (
                          <ul className="space-y-0.5 text-slate-800">
                            {d.items.map((item, idx) => (
                              <li key={idx} className="text-xs leading-snug">
                                <span className="font-mono text-slate-400 mr-1">{idx + 1}.</span>
                                <span>{item.name}</span>
                                {item.qty && (
                                  <span className="ml-1 text-[11px] font-medium text-slate-500">
                                    ({item.qty})
                                  </span>
                                )}
                                {item.amount && item.amount > 0 && (
                                  <span className="ml-1.5 font-mono text-[11px] font-semibold text-slate-700">
                                    — {formatNPR(item.amount)}
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <div className="text-slate-800">
                            <span>{d.itemsDescription}</span>
                            {getOutgoingItemsAmount(d) > 0 && (
                              <span className="ml-1.5 font-mono text-xs font-semibold text-slate-700">
                                — {formatNPR(getOutgoingItemsAmount(d))}
                              </span>
                            )}
                          </div>
                        )}
                        {d.notes && (
                          <div className="text-xs text-slate-500 mt-0.5 line-clamp-2" title={d.notes}>
                            {d.notes}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 align-top whitespace-nowrap text-xs">
                        <div className="font-medium text-slate-800">
                          {d.deliveredBy || '—'}
                        </div>
                        <div className="text-slate-500 mt-0.5">
                          Handed to: {d.handedTo || '—'}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 align-top text-right whitespace-nowrap">
                        <div className="font-mono font-semibold text-slate-900 tabular-nums">
                          {d.codAmount && d.codAmount > 0
                            ? `COD ${formatNPR(d.codAmount)}`
                            : getOutgoingItemsAmount(d) > 0
                            ? formatNPR(getOutgoingItemsAmount(d))
                            : 'No COD'}
                        </div>
                        {d.deliveryCharge && d.deliveryCharge > 0 && (
                          <div className="text-xs font-mono text-slate-500 tabular-nums mt-0.5">
                            Fee {formatNPR(d.deliveryCharge)}
                          </div>
                        )}
                        {getOutgoingIncomeAmount(d) > 0 ? (
                          <div className="text-xs font-mono font-semibold text-emerald-700 tabular-nums mt-0.5">
                            Income: +{formatNPR(getOutgoingIncomeAmount(d))} ({d.paymentMethod || 'Cash'})
                          </div>
                        ) : (
                          (d.codAmount || getOutgoingItemsAmount(d) || d.deliveryCharge) ? (
                            <div className="text-[11px] text-amber-700 mt-0.5">
                              {d.status === 'Returned' ? 'Returned (Rs. 0)' : 'Pending Collection'}
                            </div>
                          ) : null
                        )}
                      </td>
                      <td className="px-4 py-3.5 align-top whitespace-nowrap">
                        <select
                          value={d.status}
                          onChange={(e) =>
                            onUpdateOutgoingStatus(d.id, e.target.value as OutgoingDeliveryStatus)
                          }
                          aria-label={`Status for ${d.toName}`}
                          className={`text-xs font-semibold px-2.5 py-1.5 rounded-md border focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer ${OUTGOING_STATUS_STYLE[d.status]}`}
                        >
                          {OUTGOING_STATUSES.map((st) => (
                            <option key={st} value={st} className="bg-white text-slate-900">
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3.5 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => triggerOutgoingWhatsApp(d)}
                            title="WhatsApp Notify"
                            className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-md transition-colors"
                          >
                            <MessageCircle className="w-4 h-4" />
                          </button>
                          {ownerUnlocked ? (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditOutgoing(d)}
                                title="Edit Record (Owner)"
                                className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-md transition-colors"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteTarget({
                                    tab: 'outgoing',
                                    id: d.id,
                                    label: `${d.toName} — ${d.itemsDescription}`,
                                  })
                                }
                                title="Delete Record (Owner)"
                                className="p-1.5 text-red-600 hover:bg-red-50 rounded-md transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={onRequestUnlock}
                              title="Locked — Unlock Owner Mode to Edit or Delete"
                              className="p-1.5 text-slate-400 hover:text-amber-700 hover:bg-amber-50 rounded-md transition-colors"
                            >
                              <Lock className="w-3.5 h-3.5" />
                            </button>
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
      )}

      {/* 7-Day Incoming vs Outgoing Summary Chart */}
      <DeliveriesTrendChart deliveries={deliveries} />

      {/* Incoming Create / Edit Modal */}
      {inModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl max-h-[92vh] bg-white border border-slate-200 rounded-xl shadow-2xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {editingIn ? 'Edit Incoming Delivery' : 'Log Incoming Delivery'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Parcel or shipment delivered to the shop
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitIncoming} className="flex-1 overflow-y-auto p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Date &amp; Time *
                  </label>
                  <input
                    required
                    type="datetime-local"
                    value={inDateTime}
                    onChange={(e) => setInDateTime(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Status
                  </label>
                  <select
                    value={inStatus}
                    onChange={(e) => setInStatus(e.target.value as IncomingDeliveryStatus)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {INCOMING_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    From (Supplier / Courier / Person) *
                  </label>
                  <input
                    required
                    type="text"
                    value={inFromName}
                    onChange={(e) => setInFromName(e.target.value)}
                    placeholder="e.g., Kathmandu Parts Hub / NCM"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Sender / Courier Phone
                  </label>
                  <input
                    type="text"
                    value={inFromPhone}
                    onChange={(e) => setInFromPhone(e.target.value)}
                    placeholder="98XXXXXXXX"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <DeliveryItemsEditor
                  items={inItems}
                  onChange={setInItems}
                  placeholder="e.g., iPhone 13 OLED panel"
                />

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Quantity / Packages
                  </label>
                  <input
                    type="text"
                    value={inQuantity}
                    onChange={(e) => setInQuantity(e.target.value)}
                    placeholder="e.g., 2 boxes or 5 pcs"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Tracking / Bill No. (Optional)
                  </label>
                  <input
                    type="text"
                    value={inTracking}
                    onChange={(e) => setInTracking(e.target.value)}
                    placeholder="e.g., NCM-48291"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Condition
                  </label>
                  <select
                    value={inCondition}
                    onChange={(e) => setInCondition(e.target.value as IncomingCondition)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {CONDITIONS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Received By
                  </label>
                  <input
                    type="text"
                    value={inReceivedBy}
                    onChange={(e) => setInReceivedBy(e.target.value)}
                    placeholder="Staff name"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Delivery Charge (Rs., Optional)
                  </label>
                  <AmountInput
                    value={inCharge}
                    onValueChange={setInCharge}
                    placeholder="0"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Delivery Charge Paid
                  </label>
                  <select
                    value={inChargePaid}
                    onChange={(e) => setInChargePaid(e.target.value as 'Yes' | 'No')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="No">No</option>
                    <option value="Yes">Yes</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Items Amount Paid (Count as Expense)
                  </label>
                  <select
                    value={inPaymentPaid}
                    onChange={(e) => setInPaymentPaid(e.target.value as 'Yes' | 'No')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="Yes">Yes — Count in Expenses</option>
                    <option value="No">No — Unpaid / Credit</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Payment Method
                  </label>
                  <select
                    value={inPaymentMethod}
                    onChange={(e) => setInPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {ALL_PAYMENT_METHODS.map((pm) => (
                      <option key={pm} value={pm}>
                        {pm}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Notes
                  </label>
                  <textarea
                    rows={2}
                    value={inNotes}
                    onChange={(e) => setInNotes(e.target.value)}
                    placeholder="Package inspection remarks, courier notes..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              {(() => {
                const previewExpense =
                  (inPaymentPaid === 'Yes' ? getDeliveryItemsTotal(inItems) : 0) +
                  (inChargePaid === 'Yes' ? Math.max(0, Number(inCharge) || 0) : 0);
                return (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                    <span className="text-slate-600">
                      Calculated Expense (Cashbook) · Inventory unchanged
                    </span>
                    <span className="font-mono font-bold text-red-600 tabular-nums">
                      {previewExpense > 0 ? `−${formatNPR(previewExpense)}` : 'Rs. 0'}
                    </span>
                  </div>
                );
              })()}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setInModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
                >
                  {editingIn ? 'Save Changes' : 'Save Incoming'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Outgoing Create / Edit Modal */}
      {outModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl max-h-[92vh] bg-white border border-slate-200 rounded-xl shadow-2xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {editingOut ? 'Edit Outgoing Delivery' : 'Log Outgoing Delivery'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Parcel or device dispatched by the shop
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOutModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitOutgoing} className="flex-1 overflow-y-auto p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Date &amp; Time *
                  </label>
                  <input
                    required
                    type="datetime-local"
                    value={outDateTime}
                    onChange={(e) => setOutDateTime(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Status
                  </label>
                  <select
                    value={outStatus}
                    onChange={(e) => {
                      const nextSt = e.target.value as OutgoingDeliveryStatus;
                      setOutStatus(nextSt);
                      if (nextSt === 'Delivered') setOutPaymentReceived('Yes');
                      if (nextSt === 'Returned') setOutPaymentReceived('No');
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {OUTGOING_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    To (Customer / Supplier Name) *
                  </label>
                  <input
                    required
                    type="text"
                    value={outToName}
                    onChange={(e) => setOutToName(e.target.value)}
                    placeholder="e.g., Sita Sharma"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Recipient Phone
                  </label>
                  <input
                    type="text"
                    value={outToPhone}
                    onChange={(e) => setOutToPhone(e.target.value)}
                    placeholder="98XXXXXXXX"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <DeliveryItemsEditor
                  items={outItems}
                  onChange={setOutItems}
                  placeholder="e.g., Samsung A54 Back Glass"
                />

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Delivered By (Staff / Rider / Courier)
                  </label>
                  <input
                    type="text"
                    value={outDeliveredBy}
                    onChange={(e) => setOutDeliveredBy(e.target.value)}
                    placeholder="e.g., Ramesh (Rider) or Pathao"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Tracking / Slip No. (Optional)
                  </label>
                  <input
                    type="text"
                    value={outTracking}
                    onChange={(e) => setOutTracking(e.target.value)}
                    placeholder="e.g., OUT-101"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Delivery Charge (Rs., Optional)
                  </label>
                  <AmountInput
                    value={outCharge}
                    onValueChange={setOutCharge}
                    placeholder="0"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    COD Amount (Rs., Optional)
                  </label>
                  <AmountInput
                    value={outCod}
                    onValueChange={setOutCod}
                    placeholder="0"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Payment Collected (Count as Income)
                  </label>
                  <select
                    value={outStatus === 'Returned' ? 'No' : outPaymentReceived}
                    disabled={outStatus === 'Returned'}
                    onChange={(e) => setOutPaymentReceived(e.target.value as 'Yes' | 'No')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="Yes">Yes — Count in Income</option>
                    <option value="No">No — Pending Collection / Unpaid</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Payment Method
                  </label>
                  <select
                    value={outPaymentMethod}
                    onChange={(e) => setOutPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {ALL_PAYMENT_METHODS.map((pm) => (
                      <option key={pm} value={pm}>
                        {pm}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Handed To (Who received it)
                  </label>
                  <input
                    type="text"
                    value={outHandedTo}
                    onChange={(e) => setOutHandedTo(e.target.value)}
                    placeholder="e.g., Self, Security Guard, Brother"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Notes
                  </label>
                  <textarea
                    rows={2}
                    value={outNotes}
                    onChange={(e) => setOutNotes(e.target.value)}
                    placeholder="Delivery address landmark, COD instruction..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              {(() => {
                const itemsSum = getDeliveryItemsTotal(outItems);
                const charge = Math.max(0, Number(outCharge) || 0);
                const cod = Math.max(0, Number(outCod) || 0);
                const gross =
                  itemsSum > 0
                    ? Math.max(cod, itemsSum + charge)
                    : cod > 0
                    ? cod
                    : charge;
                const previewIncome =
                  outStatus === 'Returned' || outPaymentReceived === 'No' ? 0 : gross;
                return (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                    <span className="text-slate-600">
                      Calculated Income (Cashbook) · Inventory unchanged
                    </span>
                    <span className="font-mono font-bold text-emerald-700 tabular-nums">
                      {previewIncome > 0 ? `+${formatNPR(previewIncome)}` : 'Rs. 0'}
                    </span>
                  </div>
                );
              })()}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setOutModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
                >
                  {editingOut ? 'Save Changes' : 'Save Outgoing'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Custom Delete Confirmation Modal (Owner Only) */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl shadow-xl p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Delete Delivery Record?
                </h2>
                <p className="text-xs text-slate-600 mt-1 break-words">
                  {deleteTarget.label}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (deleteTarget.tab === 'incoming') {
                    onDeleteIncoming(deleteTarget.id);
                  } else {
                    onDeleteOutgoing(deleteTarget.id);
                  }
                  setDeleteTarget(null);
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
              >
                Delete Record
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
