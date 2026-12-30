import React, { useMemo, useState } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from 'lucide-react';
import {
  BS_MONTHS,
  SUPPORTED_BS_YEARS,
  WEEKDAYS,
  adToBS,
  formatBSDate,
  formatBSMonthLabel,
  formatBSShortNP,
  getBSMonthGrid,
  toNepaliDigits,
  todayBS,
} from '../utils/bsCalendar';
import { formatShortDate, todayISO } from '../utils/storage';

const AD_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const AD_MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function formatDualDateSummary(adISO: string): { ad: string; bs: string } {
  const bs = adToBS(adISO);
  return {
    ad: formatShortDate(adISO),
    bs: formatBSDate(bs),
  };
}

interface DualCalendarWidgetProps {
  /** Optional currently selected AD ISO date (YYYY-MM-DD) for filtering */
  selectedDate?: string;
  /** Optional handler invoked when user clicks any day in either calendar */
  onSelectDate?: (adISO: string) => void;
  /** Optional set of AD ISO dates that have activity (shows a subtle dot) */
  eventDates?: Set<string>;
  /** Optional close button callback */
  onClose?: () => void;
  /** Compact heading text */
  title?: string;
}

export const DualCalendarWidget: React.FC<DualCalendarWidgetProps> = ({
  selectedDate,
  onSelectDate,
  eventDates,
  onClose,
  title = 'Nepali (BS) & English (AD) Calendar',
}) => {
  const nowAD = todayISO();
  const nowBS = useMemo(() => todayBS(), []);

  const [bsView, setBsView] = useState<{ year: number; month: number }>({
    year: nowBS.year,
    month: nowBS.month,
  });

  const initialADParts = useMemo(() => {
    const [y, m] = nowAD.split('-').map(Number);
    return { year: y || 2026, month: (m || 1) - 1 }; // 0-indexed month
  }, [nowAD]);

  const [adView, setAdView] = useState<{ year: number; month: number }>(initialADParts);

  const bsGrid = useMemo(
    () => getBSMonthGrid(bsView.year, bsView.month),
    [bsView.year, bsView.month]
  );

  const adGrid = useMemo(() => {
    const first = new Date(Date.UTC(adView.year, adView.month, 1));
    const startWeekday = first.getUTCDay();
    const totalDays = new Date(Date.UTC(adView.year, adView.month + 1, 0)).getUTCDate();
    const days: {
      day: number;
      weekday: number;
      adISO: string;
      bsShort: string;
      isToday: boolean;
    }[] = [];

    for (let d = 1; d <= totalDays; d++) {
      const adISO = `${adView.year}-${String(adView.month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const bs = adToBS(adISO);
      days.push({
        day: d,
        weekday: new Date(Date.UTC(adView.year, adView.month, d)).getUTCDay(),
        adISO,
        bsShort: formatBSShortNP(bs),
        isToday: adISO === nowAD,
      });
    }
    return { startWeekday, days, totalDays };
  }, [adView.year, adView.month, nowAD]);

  const stepBS = (delta: number) => {
    setBsView((prev) => {
      let y = prev.year;
      let m = prev.month + delta;
      if (m < 1) {
        m = 12;
        y -= 1;
      } else if (m > 12) {
        m = 1;
        y += 1;
      }
      const minY = SUPPORTED_BS_YEARS[0];
      const maxY = SUPPORTED_BS_YEARS[SUPPORTED_BS_YEARS.length - 1];
      if (y < minY || y > maxY) return prev;
      return { year: y, month: m };
    });
  };

  const stepAD = (delta: number) => {
    setAdView((prev) => {
      let y = prev.year;
      let m = prev.month + delta;
      if (m < 0) {
        m = 11;
        y -= 1;
      } else if (m > 11) {
        m = 0;
        y += 1;
      }
      return { year: y, month: m };
    });
  };

  const jumpToToday = () => {
    setBsView({ year: nowBS.year, month: nowBS.month });
    setAdView(initialADParts);
    if (onSelectDate) onSelectDate(nowAD);
  };

  const todaySummary = formatDualDateSummary(nowAD);
  const bsMonthRangeAD = useMemo(() => {
    if (bsGrid.days.length === 0) return '';
    const first = bsGrid.days[0].adShort;
    const last = bsGrid.days[bsGrid.days.length - 1].adShort;
    return `${first} – ${last}`;
  }, [bsGrid.days]);

  const adMonthRangeBS = useMemo(() => {
    if (adGrid.days.length === 0) return '';
    const first = adToBS(adGrid.days[0].adISO);
    const last = adToBS(adGrid.days[adGrid.days.length - 1].adISO);
    const fm = BS_MONTHS[first.month - 1]?.np ?? '';
    const lm = BS_MONTHS[last.month - 1]?.np ?? '';
    if (first.year === last.year && first.month === last.month) {
      return `${fm} ${toNepaliDigits(first.year)}`;
    }
    return `${fm} – ${lm} ${toNepaliDigits(last.year)}`;
  }, [adGrid.days]);

  const canGoPrevBS =
    bsView.year > SUPPORTED_BS_YEARS[0] || bsView.month > 1;
  const canGoNextBS =
    bsView.year < SUPPORTED_BS_YEARS[SUPPORTED_BS_YEARS.length - 1] || bsView.month < 12;

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
      {/* Top Bar */}
      <div className="px-4 sm:px-5 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <CalendarIcon className="w-4 h-4 text-blue-700 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
              {title}
            </div>
            <div className="text-xs font-bold leading-snug mt-0.5">
              <div className="text-blue-700">{todaySummary.bs}</div>
              <div className="text-slate-900">{todaySummary.ad}</div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {selectedDate && onSelectDate && (
            <button
              type="button"
              onClick={() => onSelectDate('')}
              className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md whitespace-nowrap"
            >
              Show All Dates
            </button>
          )}
          <button
            type="button"
            onClick={jumpToToday}
            className="px-2.5 py-1 text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md whitespace-nowrap"
          >
            Today
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close calendar"
              className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-md"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Dual Month Grids */}
      <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        {/* Nepali (BS) Calendar */}
        <div className="p-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <div className="text-xs font-bold tracking-wide text-blue-700">
                नेपाली पात्रो
              </div>
              <div className="text-sm font-bold text-slate-900 mt-0.5">
                {formatBSMonthLabel(bsView.year, bsView.month)}
              </div>
              <div className="text-[11px] text-slate-500">{bsMonthRangeAD}</div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={!canGoPrevBS}
                onClick={() => stepBS(-1)}
                aria-label="Previous Nepali month"
                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-35 disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={!canGoNextBS}
                onClick={() => stepBS(1)}
                aria-label="Next Nepali month"
                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-35 disabled:cursor-not-allowed"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 mb-1">
            {WEEKDAYS.map((w) => (
              <div
                key={w.index}
                className={`text-center py-1 text-[10px] font-semibold ${
                  w.index === 6 ? 'text-rose-600' : 'text-slate-500'
                }`}
              >
                <div className="font-bold">{w.np}</div>
                <div className="font-normal opacity-75">{w.short}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: bsGrid.startWeekday }).map((_, i) => (
              <div key={`bs-empty-${i}`} className="h-11" />
            ))}
            {bsGrid.days.map((d) => {
              const isSelected = Boolean(selectedDate && selectedDate === d.adISO);
              const hasEvent = Boolean(eventDates?.has(d.adISO));
              const isSat = d.weekday === 6;
              return (
                <button
                  key={d.key}
                  type="button"
                  disabled={!onSelectDate}
                  onClick={() => onSelectDate?.(isSelected ? '' : d.adISO)}
                  title={`${BS_MONTHS[bsView.month - 1]?.np} ${toNepaliDigits(d.day)}, ${toNepaliDigits(bsView.year)} (${d.adShort})`}
                  className={`relative h-11 rounded-lg border flex flex-col items-center justify-center transition-colors ${
                    isSelected
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : d.isToday
                      ? 'bg-blue-700 border-blue-700 text-white'
                      : isSat
                      ? 'bg-rose-50/60 border-rose-100 text-rose-700 hover:bg-rose-50'
                      : 'bg-white border-slate-100 text-slate-800 hover:bg-slate-50'
                  } ${onSelectDate ? 'cursor-pointer' : 'cursor-default'}`}
                >
                  <span className="text-xs font-bold leading-none">{toNepaliDigits(d.day)}</span>
                  <span
                    className={`text-[9px] leading-none mt-1 tabular-nums ${
                      isSelected || d.isToday ? 'text-white/85' : 'text-slate-400'
                    }`}
                  >
                    {d.adShort}
                  </span>
                  {hasEvent && (
                    <span
                      className={`w-1 h-1 rounded-full absolute top-1 right-1 ${
                        isSelected || d.isToday ? 'bg-white' : 'bg-blue-600'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* English (AD) Calendar */}
        <div className="p-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <div className="text-xs font-bold tracking-wide text-slate-600">
                English Calendar
              </div>
              <div className="text-sm font-bold text-slate-900 mt-0.5">
                {AD_MONTHS[adView.month]} {adView.year}
              </div>
              <div className="text-[11px] text-slate-500">{adMonthRangeBS}</div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => stepAD(-1)}
                aria-label="Previous English month"
                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => stepAD(1)}
                aria-label="Next English month"
                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 mb-1">
            {WEEKDAYS.map((w) => (
              <div
                key={w.index}
                className={`text-center py-1 text-[10px] font-semibold ${
                  w.index === 6 ? 'text-rose-600' : 'text-slate-500'
                }`}
              >
                <div>{w.short}</div>
                <div className="font-normal opacity-0 select-none">.</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: adGrid.startWeekday }).map((_, i) => (
              <div key={`ad-empty-${i}`} className="h-11" />
            ))}
            {adGrid.days.map((d) => {
              const isSelected = Boolean(selectedDate && selectedDate === d.adISO);
              const hasEvent = Boolean(eventDates?.has(d.adISO));
              const isSat = d.weekday === 6;
              return (
                <button
                  key={d.adISO}
                  type="button"
                  disabled={!onSelectDate}
                  onClick={() => onSelectDate?.(isSelected ? '' : d.adISO)}
                  title={`${AD_MONTHS_SHORT[adView.month]} ${d.day}, ${adView.year} (${d.bsShort})`}
                  className={`relative h-11 rounded-lg border flex flex-col items-center justify-center transition-colors ${
                    isSelected
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : d.isToday
                      ? 'bg-blue-700 border-blue-700 text-white'
                      : isSat
                      ? 'bg-rose-50/60 border-rose-100 text-rose-700 hover:bg-rose-50'
                      : 'bg-white border-slate-100 text-slate-800 hover:bg-slate-50'
                  } ${onSelectDate ? 'cursor-pointer' : 'cursor-default'}`}
                >
                  <span className="text-xs font-bold leading-none tabular-nums">{d.day}</span>
                  <span
                    className={`text-[9px] leading-none mt-1 tabular-nums ${
                      isSelected || d.isToday ? 'text-white/85' : 'text-slate-400'
                    }`}
                  >
                    {d.bsShort}
                  </span>
                  {hasEvent && (
                    <span
                      className={`w-1 h-1 rounded-full absolute top-1 right-1 ${
                        isSelected || d.isToday ? 'bg-white' : 'bg-blue-600'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {onSelectDate && (
        <div className="px-4 py-2 bg-slate-50 border-t border-slate-100 text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
          <span>Click any date in either calendar to filter records for that day.</span>
          <span className="inline-flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-blue-700" /> Today
            </span>
            {eventDates && eventDates.size > 0 && (
              <span className="inline-flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-600" /> Has sales
              </span>
            )}
          </span>
        </div>
      )}
    </div>
  );
};
