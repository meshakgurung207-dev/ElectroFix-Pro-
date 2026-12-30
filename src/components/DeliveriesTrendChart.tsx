import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, ChevronDown, ChevronUp, TrendingUp } from 'lucide-react';
import { DeliveriesData } from '../types';
import { formatShortDate, todayISO } from '../utils/storage';
import { DualDate } from './DualDate';

interface DeliveriesTrendChartProps {
  deliveries: DeliveriesData;
}

interface DeliveryDayPoint {
  iso: string;
  dayLabel: string;
  shortDate: string;
  isToday: boolean;
  incoming: number;
  incomingReceived: number;
  outgoing: number;
  outgoingDelivered: number;
  total: number;
}

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function toLocalISO(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getLast7Days(
  todayIsoStr: string
): { iso: string; dayLabel: string; shortDate: string; isToday: boolean }[] {
  const [y, m, d] = todayIsoStr.split('-').map(Number);
  const todayDate = new Date(y, (m || 1) - 1, d || 1);

  const days: { iso: string; dayLabel: string; shortDate: string; isToday: boolean }[] = [];
  for (let offset = 6; offset >= 0; offset--) {
    const dt = new Date(todayDate);
    dt.setDate(todayDate.getDate() - offset);
    const iso = toLocalISO(dt);
    const isToday = iso === todayIsoStr;
    const weekday = WEEKDAY_SHORT[dt.getDay()];
    const shortDate = formatShortDate(iso);
    const shortDay = shortDate.replace(/, \d{4}$/, '');
    days.push({
      iso,
      dayLabel: `${weekday} (${shortDay})${isToday ? '*' : ''}`,
      shortDate,
      isToday,
    });
  }
  return days;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: { payload: DeliveryDayPoint }[];
}

const DeliveryChartTooltip: React.FC<CustomTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0].payload;
  return (
    <div className="bg-white border border-slate-200 rounded-lg shadow-lg px-3.5 py-2.5 text-xs min-w-[205px]">
      <div className="mb-1.5 flex items-start justify-between gap-3">
        <DualDate iso={point.iso} />
        {point.isToday && (
          <span className="text-[10px] font-semibold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded">
            Today
          </span>
        )}
      </div>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-600">
            <span className="w-2 h-2 rounded-xs bg-amber-600 inline-block" />
            Incoming
          </span>
          <span className="font-mono font-semibold tabular-nums text-slate-900">
            {point.incoming}{' '}
            <span className="text-[10px] font-normal text-emerald-700">
              ({point.incomingReceived} rcvd)
            </span>
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-600">
            <span className="w-2 h-2 rounded-xs bg-blue-600 inline-block" />
            Outgoing
          </span>
          <span className="font-mono font-semibold tabular-nums text-slate-900">
            {point.outgoing}{' '}
            <span className="text-[10px] font-normal text-emerald-700">
              ({point.outgoingDelivered} dlvd)
            </span>
          </span>
        </div>
        <div className="pt-1 mt-1 border-t border-slate-100 flex items-center justify-between gap-4">
          <span className="font-medium text-slate-700">Total Movements</span>
          <span className="font-mono font-bold tabular-nums text-slate-900">
            {point.total}
          </span>
        </div>
      </div>
    </div>
  );
};

export const DeliveriesTrendChart: React.FC<DeliveriesTrendChartProps> = ({
  deliveries,
}) => {
  const [chartType, setChartType] = useState<'bar' | 'area'>('bar');
  const [collapsed, setCollapsed] = useState(false);
  const today = todayISO();

  const {
    points,
    totalIncoming,
    totalIncomingReceived,
    totalOutgoing,
    totalOutgoingDelivered,
    rangeLabel,
  } = useMemo(() => {
    const days = getLast7Days(today);
    const inMap: Record<string, { total: number; received: number }> = {};
    const outMap: Record<string, { total: number; delivered: number }> = {};

    for (const d of days) {
      inMap[d.iso] = { total: 0, received: 0 };
      outMap[d.iso] = { total: 0, delivered: 0 };
    }

    for (const rec of deliveries.incoming) {
      const dayKey = (rec.dateTime || '').slice(0, 10);
      if (!(dayKey in inMap)) continue;
      inMap[dayKey].total += 1;
      if (rec.status === 'Received') inMap[dayKey].received += 1;
    }

    for (const rec of deliveries.outgoing) {
      const dayKey = (rec.dateTime || '').slice(0, 10);
      if (!(dayKey in outMap)) continue;
      outMap[dayKey].total += 1;
      if (rec.status === 'Delivered') outMap[dayKey].delivered += 1;
    }

    const chartPoints: DeliveryDayPoint[] = days.map((d) => {
      const incoming = inMap[d.iso].total;
      const outgoing = outMap[d.iso].total;
      return {
        ...d,
        incoming,
        incomingReceived: inMap[d.iso].received,
        outgoing,
        outgoingDelivered: outMap[d.iso].delivered,
        total: incoming + outgoing,
      };
    });

    const tIn = chartPoints.reduce((s, p) => s + p.incoming, 0);
    const tInRec = chartPoints.reduce((s, p) => s + p.incomingReceived, 0);
    const tOut = chartPoints.reduce((s, p) => s + p.outgoing, 0);
    const tOutDel = chartPoints.reduce((s, p) => s + p.outgoingDelivered, 0);
    const label =
      days.length === 7
        ? `${days[0].shortDate.replace(/, \d{4}$/, '')} – ${days[6].shortDate}`
        : '';

    return {
      points: chartPoints,
      totalIncoming: tIn,
      totalIncomingReceived: tInRec,
      totalOutgoing: tOut,
      totalOutgoingDelivered: tOutDel,
      rangeLabel: label,
    };
  }, [deliveries.incoming, deliveries.outgoing, today]);

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm sm:text-base font-semibold text-slate-900">
            7-Day Delivery Trend (Incoming vs Outgoing)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Last 7 days · {rangeLabel}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!collapsed && (
            <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setChartType('bar')}
                aria-label="Bar chart view"
                title="Bar Chart"
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  chartType === 'bar'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Bar</span>
              </button>
              <button
                type="button"
                onClick={() => setChartType('area')}
                aria-label="Trend area chart view"
                title="Trend Area Chart"
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  chartType === 'area'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <TrendingUp className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Trend</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-expanded={!collapsed}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors"
          >
            {collapsed ? (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Show Chart</span>
              </>
            ) : (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Hide</span>
              </>
            )}
          </button>
        </div>
      </div>

      {!collapsed && (
        <>
          {/* 7-Day Summary Totals */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4 mb-5 pb-4 border-b border-slate-100">
            <div className="flex items-center justify-between sm:justify-start sm:gap-3 px-3 py-2 rounded-lg bg-slate-50/80 border border-slate-100">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-xs bg-amber-600 shrink-0" />
                <span className="text-xs text-slate-600">7-Day Incoming</span>
              </div>
              <span className="font-mono text-sm font-semibold tabular-nums text-slate-900">
                {totalIncoming}{' '}
                <span className="text-[11px] font-normal text-emerald-700">
                  ({totalIncomingReceived} received)
                </span>
              </span>
            </div>

            <div className="flex items-center justify-between sm:justify-start sm:gap-3 px-3 py-2 rounded-lg bg-slate-50/80 border border-slate-100">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 shrink-0" />
                <span className="text-xs text-slate-600">7-Day Outgoing</span>
              </div>
              <span className="font-mono text-sm font-semibold tabular-nums text-slate-900">
                {totalOutgoing}{' '}
                <span className="text-[11px] font-normal text-emerald-700">
                  ({totalOutgoingDelivered} delivered)
                </span>
              </span>
            </div>

            <div className="flex items-center justify-between sm:justify-start sm:gap-3 px-3 py-2 rounded-lg bg-slate-50/80 border border-slate-100">
              <span className="text-xs font-medium text-slate-600">Total Logged (7d)</span>
              <span className="font-mono text-sm font-bold tabular-nums text-slate-900">
                {totalIncoming + totalOutgoing}
              </span>
            </div>
          </div>

          {/* Recharts Visualization */}
          <div className="w-full h-[230px]">
            <ResponsiveContainer width="100%" height="100%">
              {chartType === 'bar' ? (
                <BarChart
                  data={points}
                  margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                  barGap={4}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="dayLabel"
                    axisLine={{ stroke: '#e2e8f0' }}
                    tickLine={false}
                    tick={{ fill: '#475569', fontSize: 11 }}
                  />
                  <YAxis
                    allowDecimals={false}
                    axisLine={false}
                    tickLine={false}
                    width={36}
                    tick={{ fill: '#64748b', fontSize: 11, fontFamily: 'var(--font-mono)' }}
                  />
                  <Tooltip content={<DeliveryChartTooltip />} cursor={{ fill: '#f8fafc' }} />
                  <Legend
                    iconType="square"
                    iconSize={9}
                    wrapperStyle={{ fontSize: 12, paddingTop: 10 }}
                  />
                  <Bar
                    dataKey="incoming"
                    name="Incoming (To Shop)"
                    fill="#d97706"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  />
                  <Bar
                    dataKey="outgoing"
                    name="Outgoing (By Shop)"
                    fill="#2563eb"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  />
                </BarChart>
              ) : (
                <AreaChart
                  data={points}
                  margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="deliveriesInGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#d97706" stopOpacity={0.24} />
                      <stop offset="95%" stopColor="#d97706" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="deliveriesOutGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2563eb" stopOpacity={0.24} />
                      <stop offset="95%" stopColor="#2563eb" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="dayLabel"
                    axisLine={{ stroke: '#e2e8f0' }}
                    tickLine={false}
                    tick={{ fill: '#475569', fontSize: 11 }}
                  />
                  <YAxis
                    allowDecimals={false}
                    axisLine={false}
                    tickLine={false}
                    width={36}
                    tick={{ fill: '#64748b', fontSize: 11, fontFamily: 'var(--font-mono)' }}
                  />
                  <Tooltip content={<DeliveryChartTooltip />} />
                  <Legend
                    iconType="square"
                    iconSize={9}
                    wrapperStyle={{ fontSize: 12, paddingTop: 10 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="incoming"
                    name="Incoming (To Shop)"
                    stroke="#d97706"
                    strokeWidth={2}
                    fill="url(#deliveriesInGrad)"
                    activeDot={{ r: 5 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="outgoing"
                    name="Outgoing (By Shop)"
                    stroke="#2563eb"
                    strokeWidth={2}
                    fill="url(#deliveriesOutGrad)"
                    activeDot={{ r: 5 }}
                  />
                </AreaChart>
              )}
            </ResponsiveContainer>
          </div>
        </>
      )}
    </div>
  );
};
