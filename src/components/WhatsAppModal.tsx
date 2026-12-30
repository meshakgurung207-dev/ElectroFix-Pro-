import React, { useState, useEffect } from 'react';
import { Check, Copy, ExternalLink, MessageCircle, MessageSquareText, X } from 'lucide-react';
import { normalizeNepalPhone } from '../utils/storage';

export type NoticeLanguage = 'ne' | 'en';
export type NoticeChannel = 'whatsapp' | 'sms';

interface WhatsAppModalProps {
  open: boolean;
  onClose: () => void;
  customerName: string;
  customerPhone: string;
  initialMessage: string;
  nepaliMessage?: string;
  englishMessage?: string;
  defaultLanguage?: NoticeLanguage;
  preferredChannel?: NoticeChannel;
}

function buildSmsHref(rawPhone: string, body: string): string {
  const normalized = normalizeNepalPhone(rawPhone);
  const phoneTarget = normalized ? `+${normalized}` : '';
  const isIOS =
    typeof navigator !== 'undefined' &&
    /iPad|iPhone|iPod/.test(navigator.userAgent);
  const separator = isIOS ? '&' : '?';
  return `sms:${phoneTarget}${separator}body=${encodeURIComponent(body)}`;
}

export const WhatsAppModal: React.FC<WhatsAppModalProps> = ({
  open,
  onClose,
  customerName,
  customerPhone,
  initialMessage,
  nepaliMessage,
  englishMessage,
  defaultLanguage = 'ne',
  preferredChannel = 'whatsapp',
}) => {
  const hasBilingual = Boolean(nepaliMessage && englishMessage);
  const [language, setLanguage] = useState<NoticeLanguage>(defaultLanguage);
  const [message, setMessage] = useState(initialMessage);
  const [phone, setPhone] = useState(customerPhone);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open) {
      const startLang = hasBilingual ? defaultLanguage : 'ne';
      setLanguage(startLang);
      if (hasBilingual) {
        setMessage(startLang === 'ne' ? nepaliMessage! : englishMessage!);
      } else {
        setMessage(nepaliMessage || initialMessage);
      }
      setPhone(customerPhone);
      setCopied(false);
    }
  }, [open, initialMessage, nepaliMessage, englishMessage, customerPhone, defaultLanguage, hasBilingual]);

  if (!open) return null;

  const handleSwitchLanguage = (lang: NoticeLanguage) => {
    setLanguage(lang);
    setCopied(false);
    if (lang === 'ne' && nepaliMessage) setMessage(nepaliMessage);
    if (lang === 'en' && englishMessage) setMessage(englishMessage);
  };

  const waPhone = normalizeNepalPhone(phone);
  const waHref = waPhone
    ? `https://wa.me/${waPhone}?text=${encodeURIComponent(message)}`
    : `https://wa.me/?text=${encodeURIComponent(message)}`;
  const smsHref = buildSmsHref(phone, message);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const smsPrimary = preferredChannel === 'sms';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                smsPrimary
                  ? 'bg-blue-50 text-blue-700'
                  : 'bg-emerald-50 text-emerald-700'
              }`}
            >
              {smsPrimary ? (
                <MessageSquareText className="w-4 h-4" />
              ) : (
                <MessageCircle className="w-4 h-4" />
              )}
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Send Customer Message (WhatsApp / SMS)
              </h2>
              <p className="text-xs text-slate-500">{customerName || 'Customer'}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex-1 min-w-[200px]">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Phone / WhatsApp Number (Nepal +977 auto-added)
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="98XXXXXXXX"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            {hasBilingual && (
              <div>
                <div className="text-[11px] font-medium text-slate-500 mb-1">Language</div>
                <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
                  <button
                    type="button"
                    onClick={() => handleSwitchLanguage('ne')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                      language === 'ne'
                        ? 'bg-white text-blue-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    नेपाली
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchLanguage('en')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                      language === 'en'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    English
                  </button>
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Pre-filled Message ({language === 'ne' ? 'नेपाली' : 'English'})
            </label>
            <textarea
              rows={8}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 leading-relaxed"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-700" /> : <Copy className="w-4 h-4" />}
              {copied ? 'Copied' : 'Copy'}
            </button>

            <a
              href={smsHref}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                smsPrimary
                  ? 'text-white bg-blue-700 hover:bg-blue-800'
                  : 'text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200'
              }`}
            >
              <MessageSquareText className="w-4 h-4" />
              Send SMS
            </a>

            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                smsPrimary
                  ? 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200'
                  : 'text-white bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              <ExternalLink className="w-4 h-4" />
              WhatsApp
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
