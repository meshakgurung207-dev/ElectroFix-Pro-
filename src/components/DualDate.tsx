import React from 'react';
import { adToBS, formatBSDate } from '../utils/bsCalendar';
import { formatShortDate } from '../utils/storage';

export function formatDualDateStrings(iso: string | undefined | null): { bs: string; ad: string } {
  if (!iso) return { bs: '—', ad: '—' };
  const datePart = iso.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return { bs: iso, ad: '' };
    const isoDate = parsed.toISOString().slice(0, 10);
    return {
      bs: formatBSDate(adToBS(isoDate)),
      ad: formatShortDate(isoDate),
    };
  }
  return {
    bs: formatBSDate(adToBS(datePart)),
    ad: formatShortDate(datePart),
  };
}

function formatTimeOnly(iso: string | undefined | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

interface DualDateProps {
  iso: string | undefined | null;
  className?: string;
  size?: 'xs' | 'sm';
  inline?: boolean;
}

export const DualDate: React.FC<DualDateProps> = ({
  iso,
  className = '',
  size = 'xs',
  inline = false,
}) => {
  const { bs, ad } = formatDualDateStrings(iso);
  const textClass = size === 'sm' ? 'text-sm' : 'text-xs';

  if (inline) {
    return (
      <span className={`inline-flex flex-wrap items-baseline gap-x-2 font-bold ${textClass} ${className}`}>
        <span className="text-blue-700 whitespace-nowrap">{bs}</span>
        {ad && <span className="text-slate-900 whitespace-nowrap">{ad}</span>}
      </span>
    );
  }

  return (
    <div className={`font-bold leading-snug ${textClass} ${className}`}>
      <div className="text-blue-700 whitespace-nowrap">{bs}</div>
      {ad && <div className="text-slate-900 whitespace-nowrap">{ad}</div>}
    </div>
  );
};

interface DualDateTimeProps {
  iso: string | undefined | null;
  className?: string;
  inline?: boolean;
}

export const DualDateTime: React.FC<DualDateTimeProps> = ({
  iso,
  className = '',
  inline = false,
}) => {
  const { bs, ad } = formatDualDateStrings(iso);
  const time = formatTimeOnly(iso);

  if (inline) {
    return (
      <span className={`inline-flex flex-wrap items-baseline gap-x-2 text-xs ${className}`}>
        <strong className="text-blue-700 whitespace-nowrap">{bs}</strong>
        {ad && <strong className="text-slate-900 whitespace-nowrap">{ad}</strong>}
        {time && <span className="text-slate-500 font-normal whitespace-nowrap">{time}</span>}
      </span>
    );
  }

  return (
    <div className={`text-xs leading-snug ${className}`}>
      <div className="font-bold text-blue-700 whitespace-nowrap">{bs}</div>
      <div className="whitespace-nowrap">
        {ad && <strong className="text-slate-900">{ad}</strong>}
        {time && <span className="text-slate-500 ml-1.5 font-normal">{time}</span>}
      </div>
    </div>
  );
};
