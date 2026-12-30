import { DeliveriesData } from '../types';
import { todayISO } from './storage';

export const DELIVERIES_STORAGE_KEY = 'electrofix_deliveries';

function createInitialDeliveries(): DeliveriesData {
  const today = todayISO();
  return {
    incoming: [
      {
        id: 'dlv_in_1',
        dateTime: `${today}T10:30`,
        fromName: 'Himalayan Mobile Parts Hub',
        fromPhone: '9851033445',
        itemsDescription: 'Assorted OLED screens & charging flex boards',
        items: [{ name: 'Assorted OLED screens & charging flex boards' }],
        quantityPackages: '2 boxes',
        trackingNo: 'NCM-48291',
        condition: 'Good',
        deliveryCharge: 250,
        chargePaid: 'No',
        paymentPaid: 'No',
        paymentMethod: 'Cash',
        receivedBy: 'Bikram Thapa',
        status: 'Expected',
        notes: 'Call courier 30 mins before arrival',
        createdAt: new Date().toISOString(),
      },
    ],
    outgoing: [
      {
        id: 'dlv_out_1',
        dateTime: `${today}T11:15`,
        toName: 'Sita Sharma',
        toPhone: '9841908877',
        itemsDescription: 'Samsung A54 Original Back Glass + Type-C Cable',
        items: [{ name: 'Samsung A54 Original Back Glass + Type-C Cable' }],
        deliveredBy: 'Ramesh (Rider)',
        trackingNo: 'OUT-101',
        deliveryCharge: 100,
        codAmount: 1850,
        paymentReceived: 'No',
        paymentMethod: 'Cash',
        handedTo: 'Self',
        status: 'Out for Delivery',
        notes: 'Collect Rs. 1,850 COD on handover',
        createdAt: new Date().toISOString(),
      },
    ],
  };
}

export function loadDeliveriesData(): DeliveriesData {
  try {
    const raw = localStorage.getItem(DELIVERIES_STORAGE_KEY);
    if (!raw) {
      const seed = createInitialDeliveries();
      localStorage.setItem(DELIVERIES_STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw) as Partial<DeliveriesData>;
    return {
      incoming: Array.isArray(parsed.incoming) ? parsed.incoming : [],
      outgoing: Array.isArray(parsed.outgoing) ? parsed.outgoing : [],
    };
  } catch {
    return { incoming: [], outgoing: [] };
  }
}

export function saveDeliveriesData(deliveries: DeliveriesData): void {
  try {
    localStorage.setItem(DELIVERIES_STORAGE_KEY, JSON.stringify(deliveries));
  } catch (err) {
    console.error('Failed to save deliveries to localStorage:', err);
  }
}
