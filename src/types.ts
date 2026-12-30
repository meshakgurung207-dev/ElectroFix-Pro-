export type ViewId =
  | 'dashboard'
  | 'repairs'
  | 'inventory'
  | 'pos'
  | 'cashbook'
  | 'staff'
  | 'owner'
  | 'backup'
  | 'contacts'
  | 'deliveries';

export type RepairStatus =
  | 'Pending'
  | 'In Progress'
  | 'Waiting for Parts'
  | 'Ready for Pickup'
  | 'Delivered';

export type ItemType = 'Retail Product' | 'Repair Part';

export type PaymentMethod = 'Cash' | 'Online Transfer' | 'Bank/Card';

export type SupplierPaymentMethod = PaymentMethod | 'Due';

export interface Supplier {
  id: string;
  name: string;
  phone?: string;
  address?: string;
  notes?: string;
  createdAt: string;
}

export type ContactCategory = 'Customer' | 'Supplier' | 'Technician' | 'Delivery' | 'Other';

export interface ContactEntry {
  id: string;
  name: string;
  altName?: string;
  category?: ContactCategory;
  phone: string;
  /** Legacy single alternate phone kept for backward compatibility */
  altPhone?: string;
  /** Unlimited alternate phone numbers */
  altPhones?: string[];
  address: string;
  email?: string;
  notes: string;
  createdAt: string;
  updatedAt?: string;
}

export interface Category {
  id: string;
  name: string;
  type: ItemType;
  /** Optional parent category ID when this entry acts as a subcategory */
  parentId?: string;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  categoryId: string;
  /** Optional subcategory ID (not compulsory) */
  subCategoryId?: string;
  type: ItemType;
  costPrice: number;
  sellPrice: number;
  stock: number;
  lowStockThreshold: number;
  supplier: string;
  arrivalDate: string; // YYYY-MM-DD
  /** Optional compressed image data URL */
  image?: string;
  /** Optional hex color swatch (e.g. #2563eb) when using color instead of image */
  color?: string;
}

export interface RestockLog {
  id: string;
  productId: string;
  productName: string;
  quantityAdded: number;
  unitCost: number;
  totalCost: number;
  supplier: string;
  arrivalDate: string;
  loggedExpense: boolean;
  paymentMethod?: SupplierPaymentMethod;
  /** Initial or cumulative amount paid to supplier */
  paidAmount?: number;
  /** Remaining amount owed to supplier */
  dueAmount?: number;
  /** Method used for immediate payment when paymentMethod is 'Due' with partial paidAmount */
  paidNowMethod?: PaymentMethod;
  settledAt?: string;
  settledMethod?: PaymentMethod;
  notes?: string;
  createdAt: string;
  editedAt?: string;
}

export interface RepairPartUsed {
  productId: string;
  name: string;
  qty: number;
  unitPrice: number;
  unitCost: number;
}

export interface RepairTicket {
  id: string;
  ticketNo: string;
  customerName: string;
  customerPhone: string;
  deviceModel: string;
  imeiSerial: string;
  issue: string;
  technicianId: string;
  status: RepairStatus;
  partsUsed: RepairPartUsed[];
  laborCharge: number;
  deposit: number;
  warrantyNotes: string;
  createdAt: string;
  updatedAt: string;
  deliveredAt?: string;
  posSaleId?: string;
}

export interface SaleItem {
  kind: 'product' | 'repair';
  refId: string;
  name: string;
  qty: number;
  unitPrice: number;
  unitCost: number;
}

export interface PaymentRecord {
  id: string;
  amount: number;
  method: PaymentMethod;
  date: string;
  note?: string;
}

export interface Sale {
  id: string;
  invoiceNo: string;
  date: string; // YYYY-MM-DD
  createdAt: string;
  customerName: string;
  customerPhone: string;
  description?: string;
  items: SaleItem[];
  discount: number;
  subtotal: number;
  total: number;
  paidAmount: number;
  dueAmount: number;
  paymentMethod: PaymentMethod;
  payments: PaymentRecord[];
  /** Optional physical cash handed over by customer for change tracking */
  cashTendered?: number;
  /** Optional change returned to customer when paying with cash */
  changeReturned?: number;
  voided: boolean;
  voidReason?: string;
  voidedAt?: string;
  editedAt?: string;
}

export interface CashbookEntry {
  id: string;
  date: string; // YYYY-MM-DD
  createdAt: string;
  type: 'Income' | 'Expense';
  category: string;
  description: string;
  amount: number;
  method: PaymentMethod;
  refType?:
    | 'sale'
    | 'due_collection'
    | 'restock'
    | 'supplier_payment'
    | 'salary_advance'
    | 'salary_payment'
    | 'delivery_incoming'
    | 'delivery_outgoing'
    | 'manual';
  refId?: string;
}

export interface Role {
  id: string;
  name: string;
  isSystem?: boolean; // Owner role cannot be deleted/renamed
  /** Managed login ID assigned to this role */
  loginId?: string;
  /** Managed login username assigned to this role */
  username?: string;
  /** Salted PBKDF2 hash for this role's password (never store plaintext) */
  passwordHash?: string;
  /** Random hex salt for this role's passwordHash */
  passwordSalt?: string;
}

export type AttendanceStatus =
  | 'present'
  | 'absent'
  | 'half'
  | 'leave'
  | 'off'
  | 'unmarked';

export interface StaffMember {
  id: string;
  name: string;
  phone: string;
  roleId: string;
  payMode: 'monthly' | 'daily';
  baseSalary: number;
  dailyWage: number;
  weeklyOffDays: number[]; // 0=Sun ... 6=Sat (default [6] = Saturday)
  commissionPerRepair?: number; // legacy optional
  advances: number; // Peski
  paidAmount: number; // Settled salary this cycle
  active: boolean;
  joinedDate: string;
}

export type CustomMenuType = 'custom_page' | 'external_link' | 'quick_link';

export interface CustomMenu {
  id: string;
  label: string;
  iconName?: string;
  type: CustomMenuType;
  /** Custom content, notes, instructions, rate tables, or checklist created by owner */
  content?: string;
  /** External URL for external_link type */
  url?: string;
  /** Target view if quick_link */
  targetView?: ViewId;
  /** Target filter or search term for quick_link */
  targetFilter?: string;
  /** Visibility: available to all staff or owner/admin only */
  visibleTo: 'all' | 'owner_only';
  createdAt: string;
  updatedAt?: string;
}

export interface BackupLog {
  id: string;
  timestamp: string;
  type: 'JSON Export' | 'JSON Restore' | 'CSV Export' | 'Google Sheets Sync';
  detail: string;
  status: 'Success' | 'Failed';
}

export interface AuditLog {
  id: string;
  timestamp: string;
  action: string;
  detail: string;
}

export type MenuVisibilityMode = 'all' | 'owner_only' | 'hidden';

export interface ShopSettings {
  shopName: string;
  address: string;
  phone: string;
  warrantyDefault: string;
  ownerPin: string;
  ownerPinHash?: string;
  ownerPinSalt?: string;
  profilePhoto?: string;
  coverPhoto?: string;
  googleAccountEmail: string;
  googleSheetsWebhookUrl: string;
  googleSpreadsheetId?: string;
  googleSpreadsheetName?: string;
  lastSyncedAt?: string;
  /** Admin-controlled visibility for each standard navigation menu */
  menuVisibility?: Partial<Record<Exclude<ViewId, 'owner'>, MenuVisibilityMode>>;
  /** Admin-controlled visibility for the Weekly Sales & Repair Revenue chart on Live Dashboard */
  dashboardWeeklyChartVisibility?: MenuVisibilityMode;
  /** Admin-controlled visibility for the Nepali (BS) & English (AD) Calendar across Dashboard & POS */
  calendarVisibility?: MenuVisibilityMode;
  /** Admin-controlled visibility for CSV Import inside Inventory & Stock (default owner_only) */
  inventoryImportVisibility?: 'all' | 'owner_only';
}

export interface AppData {
  settings: ShopSettings;
  categories: Category[];
  products: Product[];
  suppliers: Supplier[];
  restockLogs: RestockLog[];
  repairs: RepairTicket[];
  sales: Sale[];
  cashbook: CashbookEntry[];
  roles: Role[];
  staff: StaffMember[];
  /** Attendance keyed by staffId -> BS date key ("2083-09-11") -> status */
  attendance: Record<string, Record<string, AttendanceStatus>>;
  customMenus: CustomMenu[];
  contacts: ContactEntry[];
  backupLogs: BackupLog[];
  auditLogs: AuditLog[];
}

export interface ReceiptPayload {
  title: string;
  refNo: string;
  date: string;
  customerName: string;
  customerPhone: string;
  deviceLine?: string;
  imeiLine?: string;
  issueLine?: string;
  description?: string;
  items: { name: string; qty: number; price: number }[];
  laborCharge?: number;
  discount?: number;
  total: number;
  paid: number;
  due: number;
  paymentMethod?: string;
  payments?: { method: string; amount: number; date?: string }[];
  cashTendered?: number;
  changeReturned?: number;
  warrantyNotes?: string;
}

export type IncomingCondition = 'Good' | 'Damaged' | 'Partial / Missing';
export type IncomingDeliveryStatus = 'Expected' | 'Received';
export type OutgoingDeliveryStatus = 'Pending' | 'Out for Delivery' | 'Delivered' | 'Returned';

export interface DeliveryItemLine {
  name: string;
  qty?: string;
  amount?: number;
}

export interface IncomingDelivery {
  id: string;
  dateTime: string; // ISO or YYYY-MM-DDTHH:mm
  fromName: string;
  fromPhone: string;
  itemsDescription: string;
  items?: DeliveryItemLine[];
  itemsAmount?: number;
  quantityPackages: string;
  trackingNo?: string;
  condition: IncomingCondition;
  deliveryCharge?: number;
  chargePaid: 'Yes' | 'No';
  paymentPaid?: 'Yes' | 'No';
  paymentMethod?: PaymentMethod;
  receivedBy: string;
  status: IncomingDeliveryStatus;
  notes: string;
  createdAt: string;
  updatedAt?: string;
}

export interface OutgoingDelivery {
  id: string;
  dateTime: string; // ISO or YYYY-MM-DDTHH:mm
  toName: string;
  toPhone: string;
  itemsDescription: string;
  items?: DeliveryItemLine[];
  itemsAmount?: number;
  deliveredBy: string;
  trackingNo?: string;
  deliveryCharge?: number;
  codAmount?: number;
  paymentReceived?: 'Yes' | 'No';
  paymentMethod?: PaymentMethod;
  handedTo: string;
  status: OutgoingDeliveryStatus;
  notes: string;
  createdAt: string;
  updatedAt?: string;
}

export interface DeliveriesData {
  incoming: IncomingDelivery[];
  outgoing: OutgoingDelivery[];
}

