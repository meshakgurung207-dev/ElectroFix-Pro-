import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquareText,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ContactEntry } from '../types';
import { genId } from '../utils/storage';
import {
  ContactsImportPlan,
  ParsedContactRow,
  buildContactsImportPlan,
  downloadContactsCsvTemplate,
  exportContactsCSV,
  getContactAltPhones,
} from '../utils/contactsCsv';
import { DualDateTime } from './DualDate';
import { NotifyOptions } from './RepairsView';

interface ContactsViewProps {
  contacts: ContactEntry[];
  shopName: string;
  shopPhone: string;
  shopAddress: string;
  ownerUnlocked: boolean;
  onSaveContact: (contact: ContactEntry, isNew: boolean) => void;
  onDeleteContact: (contactId: string) => void;
  onImportContacts: (rows: ParsedContactRow[], mode: 'update' | 'skip') => void;
  onNotify: (
    customerName: string,
    phone: string,
    message: string,
    options?: NotifyOptions
  ) => void;
  onToast: (message: string) => void;
}

export const ContactsView: React.FC<ContactsViewProps> = ({
  contacts,
  shopName,
  shopPhone,
  shopAddress,
  ownerUnlocked,
  onSaveContact,
  onDeleteContact,
  onImportContacts,
  onNotify,
  onToast,
}) => {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ContactEntry | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Import CSV modal state (Admin only)
  const [importOpen, setImportOpen] = useState(false);
  const [importFileName, setImportFileName] = useState('');
  const [importPlan, setImportPlan] = useState<ContactsImportPlan | null>(null);
  const [duplicateMode, setDuplicateMode] = useState<'update' | 'skip'>('update');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Form states
  const [name, setName] = useState('');
  const [altName, setAltName] = useState('');
  const [phone, setPhone] = useState('');
  const [altPhones, setAltPhones] = useState<string[]>([]);
  const [address, setAddress] = useState('');
  const [email, setEmail] = useState('');
  const [notes, setNotes] = useState('');

  const openNewModal = () => {
    if (!ownerUnlocked) return;
    setEditing(null);
    setName('');
    setAltName('');
    setPhone('');
    setAltPhones([]);
    setAddress('');
    setEmail('');
    setNotes('');
    setModalOpen(true);
  };

  const openEditModal = (c: ContactEntry) => {
    if (!ownerUnlocked) return;
    setEditing(c);
    setName(c.name);
    setAltName(c.altName || '');
    setPhone(c.phone);
    setAltPhones(getContactAltPhones(c));
    setAddress(c.address);
    setEmail(c.email || '');
    setNotes(c.notes);
    setModalOpen(true);
  };

  const openImportModal = () => {
    if (!ownerUnlocked) return;
    setImportFileName('');
    setImportPlan(null);
    setDuplicateMode('update');
    setImportOpen(true);
  };

  const handleImportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const plan = buildContactsImportPlan(text, contacts);
      setImportPlan(plan);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleConfirmImport = () => {
    if (!ownerUnlocked || !importPlan || importPlan.rows.length === 0) return;
    onImportContacts(importPlan.rows, duplicateMode);
    setImportOpen(false);
    setImportPlan(null);
    setImportFileName('');
  };

  const filteredContacts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...contacts]
      .filter((c) => {
        if (!q) return true;
        const alts = getContactAltPhones(c);
        return (
          c.name.toLowerCase().includes(q) ||
          (c.altName || '').toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          alts.some((p) => p.toLowerCase().includes(q)) ||
          c.address.toLowerCase().includes(q) ||
          (c.email || '').toLowerCase().includes(q) ||
          c.notes.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt));
  }, [contacts, search]);

  const handleAddAltPhoneField = () => {
    setAltPhones((prev) => [...prev, '']);
  };

  const handleUpdateAltPhone = (idx: number, val: string) => {
    setAltPhones((prev) => prev.map((p, i) => (i === idx ? val : p)));
  };

  const handleRemoveAltPhone = (idx: number) => {
    setAltPhones((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ownerUnlocked || !name.trim()) return;
    const now = new Date().toISOString();
    const cleanedPrimary = phone.trim();
    const cleanedAltPhones = getContactAltPhones({
      phone: cleanedPrimary,
      altPhones,
    });

    const entry: ContactEntry = editing
      ? {
          ...editing,
          name: name.trim(),
          altName: altName.trim() || undefined,
          phone: cleanedPrimary,
          altPhone: undefined,
          altPhones: cleanedAltPhones,
          address: address.trim(),
          email: email.trim() || undefined,
          notes: notes.trim(),
          updatedAt: now,
        }
      : {
          id: genId('cnt'),
          name: name.trim(),
          altName: altName.trim() || undefined,
          phone: cleanedPrimary,
          altPhones: cleanedAltPhones,
          address: address.trim(),
          email: email.trim() || undefined,
          notes: notes.trim(),
          createdAt: now,
          updatedAt: now,
        };

    onSaveContact(entry, !editing);
    setModalOpen(false);
  };

  const handleCopy = async (c: ContactEntry) => {
    const alts = getContactAltPhones(c);
    const lines = [
      c.name,
      c.altName ? `Alt Name: ${c.altName}` : '',
      c.phone ? `Phone: ${c.phone}` : '',
      alts.length > 0 ? `Alt Phones: ${alts.join(', ')}` : '',
      c.address ? `Address: ${c.address}` : '',
      c.email ? `Email: ${c.email}` : '',
      c.notes ? `Info: ${c.notes}` : '',
    ].filter(Boolean);
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedId(c.id);
      onToast(`Copied details for ${c.name}.`);
      setTimeout(() => setCopiedId((prev) => (prev === c.id ? null : prev)), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleNotify = (c: ContactEntry, channel: 'whatsapp' | 'sms') => {
    const targetPhone = c.phone || getContactAltPhones(c)[0] || '';
    const nepaliMessage = [
      `नमस्ते ${c.name},`,
      `${shopName} बाट सम्पर्क:`,
      ``,
      `धन्यवाद! ${shopAddress ? `${shopAddress} · ` : ''}सम्पर्क: ${shopPhone}`,
    ].join('\n');

    const englishMessage = [
      `Namaste ${c.name},`,
      `Message from ${shopName}:`,
      ``,
      `Thank you! ${shopAddress ? `${shopAddress} · ` : ''}Tel: ${shopPhone}`,
    ].join('\n');

    onNotify(c.name, targetPhone, nepaliMessage, {
      nepaliMessage,
      englishMessage,
      defaultLanguage: 'ne',
      preferredChannel: channel,
    });
  };

  const handleExportCSV = () => {
    exportContactsCSV(filteredContacts);
    onToast('Contacts CSV downloaded.');
  };

  const duplicateCount = importPlan ? importPlan.rows.filter((r) => r.isDuplicate).length : 0;
  const newCount = importPlan ? importPlan.rows.length - duplicateCount : 0;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Contacts &amp; Info
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {contacts.length} saved {contacts.length === 1 ? 'contact' : 'contacts'} · Names, alternate names, phone numbers, addresses &amp; notes
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {ownerUnlocked && (
            <button
              type="button"
              onClick={openImportModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Import CSV
            </button>
          )}
          <button
            type="button"
            disabled={filteredContacts.length === 0}
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          {ownerUnlocked && (
            <button
              type="button"
              onClick={openNewModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add Contact
            </button>
          )}
        </div>
      </div>

      {/* Search */}
      <div className="flex items-center justify-end">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, alias, phone, address, info..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
      </div>

      {/* Contacts List */}
      {filteredContacts.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <p className="text-sm text-slate-500">
            {contacts.length === 0
              ? ownerUnlocked
                ? 'No contacts saved yet. Click "Add Contact" or "Import CSV" to save names, phone numbers, addresses, and info.'
                : 'No contacts have been added by the Admin yet.'
              : 'No contacts match your search.'}
          </p>
          {ownerUnlocked && (
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={openNewModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Add First Contact
              </button>
              <button
                type="button"
                onClick={openImportModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                Import CSV
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredContacts.map((c) => {
            const alts = getContactAltPhones(c);
            const hasAnyPhone = Boolean(c.phone || alts.length > 0);
            return (
              <div
                key={c.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-3.5 hover:border-slate-300 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="text-base font-semibold text-slate-900 truncate">
                      {c.name}
                    </h2>
                    {c.altName && (
                      <p className="text-xs text-slate-500 truncate mt-0.5">
                        {c.altName}
                      </p>
                    )}
                  </div>
                  {ownerUnlocked && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(c)}
                        title="Edit Contact"
                        className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      {confirmDeleteId === c.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteContact(c.id);
                              setConfirmDeleteId(null);
                            }}
                            className="px-2 py-1 text-[10px] font-semibold text-white bg-red-600 hover:bg-red-700 rounded"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-1.5 py-1 text-[10px] font-medium text-slate-600 hover:bg-slate-100 rounded"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(c.id)}
                          title="Delete Contact (Admin)"
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded-md transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="space-y-2 text-xs text-slate-700 flex-1">
                  {hasAnyPhone && (
                    <div className="flex items-start gap-2">
                      <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                      <div className="font-mono space-y-0.5">
                        {c.phone && (
                          <div>
                            <a
                              href={`tel:${c.phone.replace(/\s+/g, '')}`}
                              className="text-slate-900 hover:text-blue-700 font-semibold"
                            >
                              {c.phone}
                            </a>
                          </div>
                        )}
                        {alts.map((ap, i) => (
                          <div key={`${ap}-${i}`}>
                            <a
                              href={`tel:${ap.replace(/\s+/g, '')}`}
                              className="text-slate-600 hover:text-blue-700 text-[11px]"
                            >
                              {ap}
                            </a>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {c.address && (
                    <div className="flex items-start gap-2">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                      <span className="text-slate-700 break-words">{c.address}</span>
                    </div>
                  )}

                  {c.email && (
                    <div className="flex items-start gap-2">
                      <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                      <a
                        href={`mailto:${c.email}`}
                        className="text-blue-700 hover:underline break-all"
                      >
                        {c.email}
                      </a>
                    </div>
                  )}

                  {c.notes && (
                    <div className="mt-2 p-2.5 bg-slate-50 border border-slate-100 rounded-lg text-xs text-slate-600 whitespace-pre-wrap break-words">
                      {c.notes}
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <DualDateTime iso={c.updatedAt || c.createdAt} />
                  <div className="flex items-center gap-1">
                    {hasAnyPhone && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleNotify(c, 'whatsapp')}
                          title="WhatsApp (नेपाली / EN)"
                          className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-md transition-colors"
                        >
                          <MessageCircle className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleNotify(c, 'sms')}
                          title="SMS / Message (नेपाली / EN)"
                          className="p-1.5 text-blue-700 hover:bg-blue-50 rounded-md transition-colors"
                        >
                          <MessageSquareText className="w-4 h-4" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => handleCopy(c)}
                      title="Copy Contact Info"
                      className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-md transition-colors"
                    >
                      {copiedId === c.id ? (
                        <Check className="w-4 h-4 text-emerald-700" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Contact Modal (Admin Only) */}
      {ownerUnlocked && modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg max-h-[92vh] bg-white border border-slate-200 rounded-xl shadow-2xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {editing ? `Edit Contact: ${editing.name}` : 'Add Contact'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Add alternate name, unlimited phone numbers, address, email, and notes
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Full Name / Shop Name *
                  </label>
                  <input
                    required
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g., Suman Mobile Suppliers"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Alternate Name (Optional)
                  </label>
                  <input
                    type="text"
                    value={altName}
                    onChange={(e) => setAltName(e.target.value)}
                    placeholder="e.g., Owner nickname, short name, or branch name"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Primary Phone Number
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="98XXXXXXXX"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                {/* Unlimited Alternate Phones */}
                <div className="sm:col-span-2 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-slate-700">
                      Alternate Phone Numbers ({altPhones.length})
                    </label>
                    <button
                      type="button"
                      onClick={handleAddAltPhoneField}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Phone
                    </button>
                  </div>

                  {altPhones.length === 0 ? (
                    <p className="text-[11px] text-slate-400">
                      Click &ldquo;Add Phone&rdquo; to add as many alternate numbers as needed.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {altPhones.map((ap, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <input
                            type="text"
                            value={ap}
                            onChange={(e) => handleUpdateAltPhone(idx, e.target.value)}
                            placeholder={`Alternate phone #${idx + 1}`}
                            className="flex-1 px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveAltPhone(idx)}
                            title="Remove phone number"
                            aria-label={`Remove alternate phone ${idx + 1}`}
                            className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Address / Location
                  </label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="e.g., Kohalpur-11, Banke (Near Main Chowk)"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Info / Notes
                  </label>
                  <textarea
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="e.g., Opening hours, bank/eSewa details, courier info, landmarks..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
                >
                  {editing ? 'Save Changes' : 'Save Contact'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Import Contacts CSV Modal (Admin Only) */}
      {ownerUnlocked && importOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl max-h-[90vh] bg-white border border-slate-200 rounded-xl shadow-2xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center">
                  <FileSpreadsheet className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Import Contacts CSV
                  </h2>
                  <p className="text-xs text-slate-500">
                    Supports Alternate Name and multiple Alternate Phones (separated by <code>;</code> or extra columns)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-slate-50 border border-dashed border-slate-300 rounded-xl">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 truncate">
                    {importFileName || 'Choose a CSV file to import'}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Columns: Name, Alternate Name, Phone, Alternate Phones, Address, Email, Info / Notes
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={downloadContactsCsvTemplate}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Sample CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Select CSV
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={handleImportFileChange}
                  />
                </div>
              </div>

              {importPlan?.error && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                  {importPlan.error}
                </div>
              )}

              {importPlan && !importPlan.error && importPlan.rows.length > 0 && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold border border-emerald-200">
                        {newCount} new
                      </span>
                      {duplicateCount > 0 && (
                        <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-700 font-semibold border border-amber-200">
                          {duplicateCount} matching existing
                        </span>
                      )}
                      {importPlan.skippedEmpty > 0 && (
                        <span className="text-slate-500">
                          ({importPlan.skippedEmpty} blank skipped)
                        </span>
                      )}
                    </div>

                    {duplicateCount > 0 && (
                      <div className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg">
                        <button
                          type="button"
                          onClick={() => setDuplicateMode('update')}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md ${
                            duplicateMode === 'update'
                              ? 'bg-white text-slate-900 shadow-xs font-semibold'
                              : 'text-slate-600'
                          }`}
                        >
                          Merge &amp; Update
                        </button>
                        <button
                          type="button"
                          onClick={() => setDuplicateMode('skip')}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md ${
                            duplicateMode === 'skip'
                              ? 'bg-white text-slate-900 shadow-xs font-semibold'
                              : 'text-slate-600'
                          }`}
                        >
                          Skip Existing
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="border border-slate-200 rounded-lg overflow-hidden max-h-64 overflow-y-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-left text-slate-500 sticky top-0">
                        <tr>
                          <th className="px-3 py-2 font-medium">Name / Alt Name</th>
                          <th className="px-3 py-2 font-medium">Phones</th>
                          <th className="px-3 py-2 font-medium">Address</th>
                          <th className="px-3 py-2 font-medium text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {importPlan.rows.map((r) => (
                          <tr key={r.rowNumber}>
                            <td className="px-3 py-2">
                              <div className="font-semibold text-slate-900">{r.name}</div>
                              {r.altName && (
                                <div className="text-[11px] text-slate-500">{r.altName}</div>
                              )}
                            </td>
                            <td className="px-3 py-2 font-mono text-[11px] text-slate-700">
                              <div>{r.phone || '—'}</div>
                              {r.altPhones.length > 0 && (
                                <div className="text-slate-500">{r.altPhones.join(', ')}</div>
                              )}
                            </td>
                            <td className="px-3 py-2 text-slate-600 max-w-[180px] truncate">
                              {r.address || '—'}
                            </td>
                            <td className="px-3 py-2 text-right whitespace-nowrap">
                              {r.isDuplicate ? (
                                <span className="text-amber-700 font-medium">
                                  {duplicateMode === 'update' ? 'Merge' : 'Skip'}
                                </span>
                              ) : (
                                <span className="text-emerald-700 font-medium">New</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {importPlan && !importPlan.error && importPlan.rows.length === 0 && (
                <div className="p-4 text-center text-xs text-slate-500 border border-slate-200 rounded-lg">
                  No valid contact rows found in this CSV file.
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 px-6 py-3.5 border-t border-slate-200 bg-slate-50/70 shrink-0">
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!importPlan || Boolean(importPlan.error) || importPlan.rows.length === 0}
                onClick={handleConfirmImport}
                className="px-5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-45 rounded-lg"
              >
                Import {importPlan?.rows.length || 0} {importPlan?.rows.length === 1 ? 'Row' : 'Rows'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
