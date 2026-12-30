import {
  CashbookEntry,
  DeliveryItemLine,
  IncomingDelivery,
  OutgoingDelivery,
} from '../types';
import { genId, todayISO } from './storage';

export function getDeliveryItemsTotal(items?: DeliveryItemLine[]): number {
  if (!Array.isArray(items) || items.length === 0) return 0;
  return items.reduce((sum, item) => sum + Math.max(0, Number(item.amount) || 0), 0);
}

export function getIncomingItemsAmount(d: IncomingDelivery): number {
  if (Array.isArray(d.items) && d.items.length > 0) {
    const sum = getDeliveryItemsTotal(d.items);
    if (sum > 0) return sum;
  }
  return Math.max(0, Number(d.itemsAmount) || 0);
}

export function getIncomingExpenseAmount(d: IncomingDelivery): number {
  const itemsAmt = getIncomingItemsAmount(d);
  const itemsExpense = d.paymentPaid === 'No' ? 0 : itemsAmt;
  const chargeExpense = d.chargePaid === 'Yes' ? Math.max(0, Number(d.deliveryCharge) || 0) : 0;
  return itemsExpense + chargeExpense;
}

export function getOutgoingItemsAmount(d: OutgoingDelivery): number {
  if (Array.isArray(d.items) && d.items.length > 0) {
    const sum = getDeliveryItemsTotal(d.items);
    if (sum > 0) return sum;
  }
  return Math.max(0, Number(d.itemsAmount) || 0);
}

export function getOutgoingIncomeAmount(d: OutgoingDelivery): number {
  if (d.status === 'Returned' || d.paymentReceived === 'No') return 0;
  const itemsAmt = getOutgoingItemsAmount(d);
  const charge = Math.max(0, Number(d.deliveryCharge) || 0);
  const cod = Math.max(0, Number(d.codAmount) || 0);
  if (itemsAmt > 0) {
    return Math.max(cod, itemsAmt + charge);
  }
  if (cod > 0) return cod;
  return charge;
}

export function removeDeliveryCashbookEntry(
  cashbook: CashbookEntry[],
  refType: 'delivery_incoming' | 'delivery_outgoing',
  deliveryId: string
): CashbookEntry[] {
  return cashbook.filter((c) => !(c.refType === refType && c.refId === deliveryId));
}

export function syncIncomingDeliveryCashbook(
  cashbook: CashbookEntry[],
  record: IncomingDelivery
): CashbookEntry[] {
  const existing = cashbook.find(
    (c) => c.refType === 'delivery_incoming' && c.refId === record.id
  );
  const filtered = removeDeliveryCashbookEntry(cashbook, 'delivery_incoming', record.id);
  const expenseAmt = getIncomingExpenseAmount(record);
  if (expenseAmt <= 0) return filtered;

  const entryDate = (record.dateTime || '').slice(0, 10) || todayISO();
  const desc = `Incoming Delivery — ${record.fromName}${
    record.itemsDescription ? ` · ${record.itemsDescription}` : ''
  }`;

  const entry: CashbookEntry = {
    id: existing?.id || genId('cb'),
    date: /^\d{4}-\d{2}-\d{2}$/.test(entryDate) ? entryDate : todayISO(),
    createdAt: existing?.createdAt || record.createdAt || new Date().toISOString(),
    type: 'Expense',
    category: 'Delivery Expense',
    description: desc,
    amount: expenseAmt,
    method: record.paymentMethod || 'Cash',
    refType: 'delivery_incoming',
    refId: record.id,
  };
  return [entry, ...filtered];
}

export function syncOutgoingDeliveryCashbook(
  cashbook: CashbookEntry[],
  record: OutgoingDelivery
): CashbookEntry[] {
  const existing = cashbook.find(
    (c) => c.refType === 'delivery_outgoing' && c.refId === record.id
  );
  const filtered = removeDeliveryCashbookEntry(cashbook, 'delivery_outgoing', record.id);
  const incomeAmt = getOutgoingIncomeAmount(record);
  if (incomeAmt <= 0) return filtered;

  const entryDate = (record.dateTime || '').slice(0, 10) || todayISO();
  const desc = `Outgoing Delivery — ${record.toName}${
    record.itemsDescription ? ` · ${record.itemsDescription}` : ''
  }`;

  const entry: CashbookEntry = {
    id: existing?.id || genId('cb'),
    date: /^\d{4}-\d{2}-\d{2}$/.test(entryDate) ? entryDate : todayISO(),
    createdAt: existing?.createdAt || record.createdAt || new Date().toISOString(),
    type: 'Income',
    category: 'Delivery Income',
    description: desc,
    amount: incomeAmt,
    method: record.paymentMethod || 'Cash',
    refType: 'delivery_outgoing',
    refId: record.id,
  };
  return [entry, ...filtered];
}
