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
import { BarChart3, Eye, EyeOff, Lock, TrendingUp } from 'lucide-react';
import { AppData, MenuVisibilityMode, ShopSettings } from '../types';
import { formatNPR, formatShortDate, todayISO } from '../utils/storage';
import {
  VISIBILITY_OPTIONS,
  getDashboardChartVisibility,
  isVisibleForRole,
} from '../utils/menuVisibility';
import { DualDate } from './DualDate';

interface WeeklyRevenueChartProps {
  data: AppData;
  ownerUnlocked: boolean;
  onUpdateSettings: (patch: Partial<ShopSettings>, auditNote?: string) => void;
}

interface DayPoint {
  iso: string;
  dayLabel: string;
  shortDate: string;
  isToday: boolean;
  sales: number;
  repairs: number;
  total: number;
}

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function toLocalISO(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getCurrentWeekDays(todayIsoStr: string): { iso: string; dayLabel: string; shortDate: string; isToday: boolean }[] {
  const [y, m, d] = todayIsoStr.split('-').map(Number);
  const todayDate = new Date(y, (m || 1) - 1, d || 1);
  const dayOfWeek = todayDate.getDay(); // 0 = Sun ... 6 = Sat
  const sunday = new Date(todayDate);
  sunday.setDate(todayDate.getDate() - dayOfWeek);

  const days: { iso: string; dayLabel: string; shortDate: string; isToday: boolean }[] = [];
  for (let i = 0; i < 7; i++) {
    const dt = new Date(sunday);
    dt.setDate(sunday.getDate() + i);
    const iso = toLocalISO(dt);
    const isToday = iso === todayIsoStr;
    days.push({
      iso,
      dayLabel: `${WEEKDAY_SHORT[i]}${isToday ? '*' : ''}`,
      shortDate: formatShortDate(iso),
      isToday,
    });
  }
  return days;
}

function formatYAxisTick(value: number): string {
  if (value === 0) return '0';
  if (value >= 100000) return `${(value / 100000).toFixed(value % 100000 === 0 ? 0 : 1)}L`;
  if (value >= 1000) return `${(value / 1000).toFixed(value % 1000 === 0 ? 0 : 1)}k`;
  return String(Math.round(value));
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: { dataKey: string; value: number; color: string; payload: DayPoint }[];
}

const ChartTooltip: React.FC<CustomTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0].payload;
  return (
    <div className="bg-white border border-slate-200 rounded-lg shadow-lg px-3.5 py-2.5 text-xs min-w-[180px]">
      <div className="mb-1.5 flex items-start justify-between gap-3">
        <DualDate iso={point.iso} />
        {point.isToday && (
          <span className="text-[10px] font-semibold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded">
            Today
          </span>
        )}
      </div>
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-600">
            <span className="w-2 h-2 rounded-xs bg-blue-600 inline-block" />
            Retail Sales
          </span>
          <span className="font-mono font-semibold tabular-nums text-slate-900">
            {formatNPR(point.sales)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-600">
            <span className="w-2 h-2 rounded-xs bg-emerald-500 inline-block" />
            Repair Revenue
          </span>
          <span className="font-mono font-semibold tabular-nums text-slate-900">
            {formatNPR(point.repairs)}
          </span>
        </div>
        <div className="pt-1 mt-1 border-t border-slate-100 flex items-center justify-between gap-4">
          <span className="font-medium text-slate-700">Total</span>
          <span className="font-mono font-bold tabular-nums text-slate-900">
            {formatNPR(point.total)}
          </span>
        </div>
      </div>
    </div>
  );
};

export const WeeklyRevenueChart: React.FC<WeeklyRevenueChartProps> = ({
  data,
  ownerUnlocked,
  onUpdateSettings,
}) => {
  const [chartType, setChartType] = useState<'bar' | 'area'>('bar');
  const visibility = getDashboardChartVisibility(data.settings);
  const canView = isVisibleForRole(visibility, ownerUnlocked);
  const today = todayISO();

  const { points, weekSales, weekRepairs, weekTotal, rangeLabel } = useMemo(() => {
    const days = getCurrentWeekDays(today);
    const salesByDay: Record<string, number> = {};
    const repairsByDay: Record<string, number> = {};
    for (const d of days) {
      salesByDay[d.iso] = 0;
      repairsByDay[d.iso] = 0;
    }

    // 1. Allocate non-voided POS sales net total proportionally between products and repairs
    for (const sale of data.sales) {
      if (sale.voided) continue;
      if (!(sale.date in salesByDay)) continue;

      let prodLineSum = 0;
      let repairLineSum = 0;
      for (const item of sale.items) {
        const line = item.qty * item.unitPrice;
        if (item.kind === 'repair') repairLineSum += line;
        else prodLineSum += line;
      }
      const lineTotal = prodLineSum + repairLineSum;
      if (lineTotal <= 0) {
        salesByDay[sale.date] += Math.max(0, sale.total);
      } else {
        const repairShare = Math.round((repairLineSum / lineTotal) * Math.max(0, sale.total));
        const prodShare = Math.max(0, sale.total) - repairShare;
        repairsByDay[sale.date] += repairShare;
        salesByDay[sale.date] += prodShare;
      }
    }

    // 2. Include delivered repairs not yet linked to a POS invoice on their delivery date
    for (const rep of data.repairs) {
      if (rep.posSaleId || rep.status !== 'Delivered') continue;
      const deliveredDay = (rep.deliveredAt || rep.updatedAt || '').slice(0, 10);
      if (!(deliveredDay in repairsByDay)) continue;
      const partsTotal = rep.partsUsed.reduce((s, p) => s + p.qty * p.unitPrice, 0);
      repairsByDay[deliveredDay] += partsTotal + rep.laborCharge;
    }

    const chartPoints: DayPoint[] = days.map((d) => {
      const sales = Math.round(salesByDay[d.iso] || 0);
      const repairs = Math.round(repairsByDay[d.iso] || 0);
      return {
        ...d,
        sales,
        repairs,
        total: sales + repairs,
      };
    });

    const wSales = chartPoints.reduce((s, p) => s + p.sales, 0);
    const wRepairs = chartPoints.reduce((s, p) => s + p.repairs, 0);
    const label =
      days.length === 7 ? `${days[0].shortDate.replace(/, \d{4}$/, '')} – ${days[6].shortDate}` : '';

    return {
      points: chartPoints,
      weekSales: wSales,
      weekRepairs: wRepairs,
      weekTotal: wSales + wRepairs,
      rangeLabel: label,
    };
  }, [data.sales, data.repairs, today]);

  const handleSetVisibility = (mode: MenuVisibilityMode) => {
    const label = VISIBILITY_OPTIONS.find((o) => o.value === mode)?.label ?? mode;
    onUpdateSettings(
      { dashboardWeeklyChartVisibility: mode },
      `Dashboard Weekly Revenue Chart visibility set to ${label}`
    );
  };

  // Staff cannot see chart when Admin Only or Hidden
  if (!canView && !ownerUnlocked) {
    return null;
  }

  // Admin sees a slim bar when hidden so they can easily bring it back
  if (visibility === 'hidden' && ownerUnlocked) {
    return (
      <div className="bg-white border border-dashed border-slate-300 rounded-xl px-5 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <EyeOff className="w-4 h-4 text-slate-400" />
          <span>
            <strong className="text-slate-800">Weekly Sales &amp; Repair Revenue chart</strong> is currently hidden from the Live Dashboard.
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleSetVisibility('owner_only')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
          >
            <Lock className="w-3.5 h-3.5" />
            Show to Admin Only
          </button>
          <button
            type="button"
            onClick={() => handleSetVisibility('all')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
          >
            <Eye className="w-3.5 h-3.5" />
            Show to All Users
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm sm:text-base font-semibold text-slate-900">
              Weekly Sales &amp; Repair Revenue
            </h2>
            {ownerUnlocked && visibility === 'owner_only' && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                <Lock className="w-2.5 h-2.5" />
                Admin Only
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Current week (Sun–Sat) · {rangeLabel}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Chart type switch */}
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
              aria-label="Area trend view"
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

          {/* Admin-only visibility selector */}
          {ownerUnlocked && (
            <div className="inline-flex items-center gap-1.5">
              <label htmlFor="weekly-chart-visibility" className="sr-only">
                Chart visibility
              </label>
              <select
                id="weekly-chart-visibility"
                value={visibility}
                onChange={(e) => handleSetVisibility(e.target.value as MenuVisibilityMode)}
                title="Choose who can see this chart on the Live Dashboard"
                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {VISIBILITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    Visibility: {opt.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Weekly Totals Summary Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5 pb-4 border-b border-slate-100">
        <div className="flex items-center justify-between sm:justify-start sm:gap-3 px-3 py-2 rounded-lg bg-slate-50/80 border border-slate-100">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 shrink-0" />
            <span className="text-xs text-slate-600">Retail Sales</span>
          </div>
          <span className="font-mono text-sm font-semibold tabular-nums text-slate-900">
            {formatNPR(weekSales)}
          </span>
        </div>
        <div className="flex items-center justify-between sm:justify-start sm:gap-3 px-3 py-2 rounded-lg bg-slate-50/80 border border-slate-100">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 shrink-0" />
            <span className="text-xs text-slate-600">Repair Revenue</span>
          </div>
          <span className="font-mono text-sm font-semibold tabular-nums text-slate-900">
            {formatNPR(weekRepairs)}
          </span>
        </div>
        <div className="flex items-center justify-between sm:justify-start sm:gap-3 px-3 py-2 rounded-lg bg-slate-50/80 border border-slate-100">
          <span className="text-xs font-medium text-slate-600">Week Combined</span>
          <span className="font-mono text-sm font-bold tabular-nums text-slate-900">
            {formatNPR(weekTotal)}
          </span>
        </div>
      </div>

      {/* Recharts Graph */}
      <div className="w-full h-[260px]">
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
                tick={{ fill: '#475569', fontSize: 12 }}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                width={52}
                tickFormatter={formatYAxisTick}
                tick={{ fill: '#64748b', fontSize: 11, fontFamily: 'var(--font-mono)' }}
              />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: '#f8fafc' }} />
              <Legend
                iconType="square"
                iconSize={9}
                wrapperStyle={{ fontSize: 12, paddingTop: 10 }}
              />
              <Bar
                dataKey="sales"
                name="Retail Sales"
                fill="#2563eb"
                radius={[4, 4, 0, 0]}
                maxBarSize={28}
              />
              <Bar
                dataKey="repairs"
                name="Repair Revenue"
                fill="#10b981"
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
                <linearGradient id="weeklySalesGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#2563eb" stopOpacity={0.22} />
                  <stop offset="95%" stopColor="#2563eb" stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="weeklyRepairGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.22} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis
                dataKey="dayLabel"
                axisLine={{ stroke: '#e2e8f0' }}
                tickLine={false}
                tick={{ fill: '#475569', fontSize: 12 }}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                width={52}
                tickFormatter={formatYAxisTick}
                tick={{ fill: '#64748b', fontSize: 11, fontFamily: 'var(--font-mono)' }}
              />
              <Tooltip content={<ChartTooltip />} />
              <Legend
                iconType="square"
                iconSize={9}
                wrapperStyle={{ fontSize: 12, paddingTop: 10 }}
              />
              <Area
                type="monotone"
                dataKey="sales"
                name="Retail Sales"
                stroke="#2563eb"
                strokeWidth={2}
                fill="url(#weeklySalesGrad)"
                activeDot={{ r: 5 }}
              />
              <Area
                type="monotone"
                dataKey="repairs"
                name="Repair Revenue"
                stroke="#10b981"
                strokeWidth={2}
                fill="url(#weeklyRepairGrad)"
                activeDot={{ r: 5 }}
              />
            </AreaChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
};
