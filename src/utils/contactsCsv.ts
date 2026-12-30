import { ContactEntry } from '../types';
import { parseCSV } from './csvImport';
import { downloadCSV, genId, todayISO } from './storage';

/** Returns all deduplicated, non-empty alternate phone numbers for a contact. */
export function getContactAltPhones(c: Pick<ContactEntry, 'phone' | 'altPhone' | 'altPhones'>): string[] {
  const primary = (c.phone || '').trim();
  const seen = new Set<string>();
  if (primary) seen.add(primary.toLowerCase());
  const out: string[] = [];

  const pushClean = (val: string | undefined | null) => {
    if (!val) return;
    const trimmed = val.trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(trimmed);
  };

  if (Array.isArray(c.altPhones)) {
    for (const p of c.altPhones) pushClean(p);
  }
  if (c.altPhone) pushClean(c.altPhone);

  return out;
}

/** Splits a cell containing one or more phone numbers separated by ; | newline or comma. */
function splitPhones(raw: string): string[] {
  return raw
    .split(/[;|,\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function exportContactsCSV(contacts: ContactEntry[]): void {
  const headers = [
    'Name',
    'Alternate Name',
    'Phone',
    'Alternate Phones',
    'Address',
    'Email',
    'Info / Notes',
    'Last Updated',
  ];
  const rows = contacts.map((c) => {
    const alts = getContactAltPhones(c);
    return [
      c.name,
      c.altName || '',
      c.phone,
      alts.join('; '),
      c.address,
      c.email || '',
      c.notes,
      (c.updatedAt || c.createdAt).slice(0, 10),
    ];
  });
  downloadCSV(`contacts_${todayISO()}.csv`, headers, rows);
}

export function downloadContactsCsvTemplate(): void {
  const headers = [
    'Name',
    'Alternate Name',
    'Phone',
    'Alternate Phones',
    'Address',
    'Email',
    'Info / Notes',
  ];
  const rows = [
    [
      'Example Supplier Pvt. Ltd.',
      'Example Shop',
      '9841000000',
      '9801000001; 9812000002',
      'Kohalpur-11, Banke',
      'contact@example.com',
      'Opens 9 AM - 7 PM',
    ],
  ];
  downloadCSV('contacts_import_template.csv', headers, rows);
}

export interface ParsedContactRow {
  rowNumber: number;
  name: string;
  altName?: string;
  phone: string;
  altPhones: string[];
  address: string;
  email?: string;
  notes: string;
  isDuplicate: boolean;
  existingId?: string;
}

export interface ContactsImportPlan {
  rows: ParsedContactRow[];
  skippedEmpty: number;
  error?: string;
}

function normHeader(h: string): string {
  return h.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
}

export function buildContactsImportPlan(
  csvText: string,
  existingContacts: ContactEntry[]
): ContactsImportPlan {
  const grid = parseCSV(csvText);
  if (grid.length === 0) {
    return { rows: [], skippedEmpty: 0, error: 'The CSV file is empty.' };
  }

  const headerRow = grid[0].map(normHeader);
  const nameIdx = headerRow.findIndex(
    (h) =>
      h === 'name' ||
      h === 'full name' ||
      h === 'shop name' ||
      h === 'contact name' ||
      h === 'full name / shop name'
  );
  const altNameIdx = headerRow.findIndex(
    (h) =>
      h === 'alternate name' ||
      h === 'alt name' ||
      h === 'other name' ||
      h === 'alias' ||
      h === 'nickname' ||
      h === 'secondary name'
  );
  const phoneIdx = headerRow.findIndex(
    (h) =>
      h === 'phone' ||
      h === 'phone number' ||
      h === 'primary phone' ||
      h === 'mobile' ||
      h === 'contact' ||
      h === 'telephone' ||
      h === 'tel'
  );
  const altPhoneIdxs: number[] = [];
  headerRow.forEach((h, i) => {
    if (i === phoneIdx) return;
    if (
      h.includes('alt phone') ||
      h.includes('alternate phone') ||
      h.includes('other phone') ||
      h.includes('secondary phone') ||
      h.includes('extra phone') ||
      /^phone\s*\d+$/.test(h) ||
      /^mobile\s*\d+$/.test(h)
    ) {
      altPhoneIdxs.push(i);
    }
  });
  const addressIdx = headerRow.findIndex(
    (h) => h === 'address' || h === 'location' || h === 'address / location'
  );
  const emailIdx = headerRow.findIndex((h) => h === 'email' || h === 'e mail');
  const notesIdx = headerRow.findIndex(
    (h) =>
      h === 'info / notes' ||
      h === 'info' ||
      h === 'notes' ||
      h === 'note' ||
      h === 'description' ||
      h === 'remarks'
  );

  if (nameIdx === -1) {
    return {
      rows: [],
      skippedEmpty: 0,
      error: 'Could not find a "Name" column in the CSV header row.',
    };
  }

  const existingByName = new Map<string, ContactEntry>();
  for (const c of existingContacts) {
    existingByName.set(c.name.trim().toLowerCase(), c);
  }

  const rows: ParsedContactRow[] = [];
  let skippedEmpty = 0;

  for (let i = 1; i < grid.length; i++) {
    const r = grid[i];
    const name = (r[nameIdx] || '').trim();
    if (!name) {
      skippedEmpty++;
      continue;
    }

    const altName = altNameIdx >= 0 ? (r[altNameIdx] || '').trim() || undefined : undefined;
    const rawPrimary = phoneIdx >= 0 ? (r[phoneIdx] || '').trim() : '';
    const primaryParts = rawPrimary ? splitPhones(rawPrimary) : [];
    const phone = primaryParts[0] || '';
    const collectedAlts: string[] = primaryParts.slice(1);

    for (const idx of altPhoneIdxs) {
      const cell = (r[idx] || '').trim();
      if (cell) collectedAlts.push(...splitPhones(cell));
    }

    const altPhones = getContactAltPhones({
      phone,
      altPhones: collectedAlts,
    });

    const address = addressIdx >= 0 ? (r[addressIdx] || '').trim() : '';
    const email = emailIdx >= 0 ? (r[emailIdx] || '').trim() || undefined : undefined;
    const notes = notesIdx >= 0 ? (r[notesIdx] || '').trim() : '';

    const match = existingByName.get(name.toLowerCase());
    rows.push({
      rowNumber: i + 1,
      name,
      altName,
      phone,
      altPhones,
      address,
      email,
      notes,
      isDuplicate: Boolean(match),
      existingId: match?.id,
    });
  }

  return { rows, skippedEmpty };
}

export function applyContactsImport(
  existingContacts: ContactEntry[],
  rows: ParsedContactRow[],
  mode: 'update' | 'skip'
): { nextContacts: ContactEntry[]; added: number; updated: number; skipped: number } {
  const now = new Date().toISOString();
  const next = [...existingContacts];
  const byId = new Map<string, number>();
  next.forEach((c, idx) => byId.set(c.id, idx));

  let added = 0;
  let updated = 0;
  let skipped = 0;
  const newlyAdded: ContactEntry[] = [];

  for (const row of rows) {
    if (row.isDuplicate && row.existingId && byId.has(row.existingId)) {
      if (mode === 'skip') {
        skipped++;
        continue;
      }
      const idx = byId.get(row.existingId)!;
      const cur = next[idx];
      const mergedPhone = row.phone || cur.phone;
      const mergedAlts = getContactAltPhones({
        phone: mergedPhone,
        altPhones: [
          ...getContactAltPhones(cur),
          ...(row.phone && cur.phone && row.phone !== cur.phone ? [cur.phone] : []),
          ...row.altPhones,
        ],
      });
      next[idx] = {
        ...cur,
        altName: row.altName || cur.altName,
        phone: mergedPhone,
        altPhone: undefined,
        altPhones: mergedAlts,
        address: row.address || cur.address,
        email: row.email || cur.email,
        notes: row.notes || cur.notes,
        updatedAt: now,
      };
      updated++;
    } else {
      newlyAdded.push({
        id: genId('cnt'),
        name: row.name,
        altName: row.altName,
        phone: row.phone,
        altPhones: row.altPhones,
        address: row.address,
        email: row.email,
        notes: row.notes,
        createdAt: now,
        updatedAt: now,
      });
      added++;
    }
  }

  return {
    nextContacts: [...newlyAdded, ...next],
    added,
    updated,
    skipped,
  };
}
