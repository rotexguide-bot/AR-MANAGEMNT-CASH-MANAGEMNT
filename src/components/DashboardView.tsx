import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
  ComposedChart,
  Line,
} from 'recharts';
import { ArrowUpRight, FileSpreadsheet, Printer } from 'lucide-react';
import {
  AgeingBucket,
  ArRecord,
  DailyCashSheet,
} from '../types';
import {
  computeDayTotals,
  formatDisplayDate,
  formatINRCompact,
  formatINRDec,
  getAgeingBucket,
  getBucketMeta,
  getDaysOverdue,
} from '../lib/format';

interface DashboardViewProps {
  darkMode: boolean;
  daySheets: DailyCashSheet[];
  arRecords: ArRecord[];
  onFilterBucket: (bucket: AgeingBucket) => void;
  onOpenParty: (partyName: string) => void;
  onOpenRegister: () => void;
  onOpenFollowups: () => void;
  onPrint: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  darkMode,
  daySheets,
  arRecords,
  onFilterBucket,
  onOpenParty,
  onOpenRegister,
  onOpenFollowups,
  onPrint,
}) => {
  const stats = useMemo(() => {
    const latestSheet = daySheets[0] ? computeDayTotals(daySheets[0]) : null;
    const allTotals = daySheets.map(computeDayTotals);

    const openAr = arRecords.filter((r) => r.balanceDue > 0 && r.status !== 'Settled');
    const debtorsTotal = openAr
      .filter((r) => r.type === 'Debtor')
      .reduce((s, r) => s + r.balanceDue, 0);
    const pendingTotal = openAr
      .filter((r) => r.type === 'Pending')
      .reduce((s, r) => s + r.balanceDue, 0);
    const totalReceivables = debtorsTotal + pendingTotal;

    const bucketTotals: Record<AgeingBucket, { amount: number; count: number }> = {
      '0-30': { amount: 0, count: 0 },
      '31-60': { amount: 0, count: 0 },
      '61-90': { amount: 0, count: 0 },
      '90+': { amount: 0, count: 0 },
    };
    for (const r of openAr) {
      const b = getAgeingBucket(getDaysOverdue(r.dueDate, r.status));
      bucketTotals[b].amount += r.balanceDue;
      bucketTotals[b].count += 1;
    }

    const partyMap = new Map<
      string,
      { partyName: string; amount: number; maxDays: number; count: number; types: Set<string> }
    >();
    for (const r of openAr) {
      const days = getDaysOverdue(r.dueDate, r.status);
      const ex = partyMap.get(r.partyName) || {
        partyName: r.partyName,
        amount: 0,
        maxDays: 0,
        count: 0,
        types: new Set<string>(),
      };
      ex.amount += r.balanceDue;
      ex.maxDays = Math.max(ex.maxDays, days);
      ex.count += 1;
      ex.types.add(r.type);
      partyMap.set(r.partyName, ex);
    }

    const topParties = Array.from(partyMap.values())
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5);

    const trend = [...allTotals]
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-14)
      .map((d) => ({
        date: d.date,
        label: formatDisplayDate(d.date).slice(0, 5),
        cashIn: d.cashIn,
        cashOut: d.cashOut,
        phonePe: d.phonePe,
        netCash: d.netCash,
      }));

    return {
      latestSheet,
      debtorsTotal,
      pendingTotal,
      totalReceivables,
      openArCount: openAr.length,
      bucketTotals,
      topParties,
      trend,
    };
  }, [daySheets, arRecords]);

  const bucketChartData = useMemo(
    () =>
      (['0-30', '31-60', '61-90', '90+'] as AgeingBucket[]).map((bucket) => ({
        bucket,
        name:
          bucket === '0-30'
            ? '0–30d Current'
            : bucket === '31-60'
            ? '31–60d Watch'
            : bucket === '61-90'
            ? '61–90d Overdue'
            : '90+d Critical',
        amount: stats.bucketTotals[bucket].amount,
        count: stats.bucketTotals[bucket].count,
        color: getBucketMeta(bucket).barColor,
      })),
    [stats.bucketTotals]
  );

  const gridColor = darkMode ? '#1C2942' : '#E2E8F0';
  const axisColor = darkMode ? '#94A3B8' : '#64748B';
  const tooltipStyle = {
    backgroundColor: darkMode ? '#0A1120' : '#FFFFFF',
    border: `1px solid ${darkMode ? '#293957' : '#E2E8F0'}`,
    borderRadius: '8px',
    color: darkMode ? '#F8FAFC' : '#0F172A',
    fontSize: '12px',
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {daySheets.length} daily cash sheets · {stats.openArCount} open Debtor &amp; Pending entries auto-synced
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenRegister}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Open Daily Register
          </button>
          <button
            type="button"
            onClick={onOpenFollowups}
            className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-800/50 cursor-pointer"
          >
            Follow-Up Queue
          </button>
          <button
            type="button"
            onClick={onPrint}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-800/50 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>
        </div>
      </div>

      {/* 5 Executive KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <div className="bg-white dark:bg-[#0E1626] border border-slate-200 dark:border-slate-800/90 rounded-xl p-5">
          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
            Latest Cash In
          </p>
          <p className="mt-2 text-2xl font-mono font-bold tabular-nums text-slate-900 dark:text-white">
            {formatINRCompact(stats.latestSheet?.cashIn || 0)}
          </p>
          <p className="mt-1 text-xs font-mono text-slate-500 dark:text-slate-400">
            {stats.latestSheet ? formatDisplayDate(stats.latestSheet.date) : 'No sheet'} · {formatINRDec(stats.latestSheet?.cashIn || 0)}
          </p>
        </div>

        <div className="bg-white dark:bg-[#0E1626] border border-slate-200 dark:border-slate-800/90 rounded-xl p-5">
          <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
            Closing Net Cash
          </p>
          <p className="mt-2 text-2xl font-mono font-bold tabular-nums text-slate-900 dark:text-white">
            {formatINRCompact(stats.latestSheet?.netCash || 0)}
          </p>
          <p className="mt-1 text-xs font-mono text-rose-600 dark:text-rose-400">
            Out: {formatINRDec(stats.latestSheet?.cashOut || 0)}
          </p>
        </div>

        <div className="bg-white dark:bg-[#0E1626] border border-slate-200 dark:border-slate-800/90 rounded-xl p-5">
          <p className="text-xs font-medium text-cyan-700 dark:text-cyan-400">
            PhonePe Received
          </p>
          <p className="mt-2 text-2xl font-mono font-bold tabular-nums text-slate-900 dark:text-white">
            {formatINRCompact(stats.latestSheet?.phonePe || 0)}
          </p>
          <p className="mt-1 text-xs font-mono text-slate-500 dark:text-slate-400">
            {formatINRDec(stats.latestSheet?.phonePe || 0)}
          </p>
        </div>

        <div className="bg-white dark:bg-[#0E1626] border border-slate-200 dark:border-slate-800/90 rounded-xl p-5">
          <p className="text-xs font-medium text-orange-700 dark:text-orange-400">
            Total Debtors (AR)
          </p>
          <p className="mt-2 text-2xl font-mono font-bold tabular-nums text-slate-900 dark:text-white">
            {formatINRCompact(stats.debtorsTotal)}
          </p>
          <p className="mt-1 text-xs font-mono text-slate-500 dark:text-slate-400">
            {formatINRDec(stats.debtorsTotal)}
          </p>
        </div>

        <div className="bg-white dark:bg-[#0E1626] border border-slate-200 dark:border-slate-800/90 rounded-xl p-5">
          <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
            Total Pending (AR)
          </p>
          <p className="mt-2 text-2xl font-mono font-bold tabular-nums text-slate-900 dark:text-white">
            {formatINRCompact(stats.pendingTotal)}
          </p>
          <p className="mt-1 text-xs font-mono text-slate-500 dark:text-slate-400">
            All AR: {formatINRCompact(stats.totalReceivables)}
          </p>
        </div>
      </section>

      {/* Charts + Top Parties */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7 bg-white dark:bg-[#0E1626] border border-slate-200 dark:border-slate-800/90 rounded-xl p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                AR Ageing Distribution (Debtors + Pending)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Auto-calculated from your Daily Cash Sheets. Click any bar to filter AR list.
              </p>
            </div>
            <span className="text-xs font-mono text-slate-400">
              {formatINRDec(stats.totalReceivables)}
            </span>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={bucketChartData} margin={{ top: 8, right: 12, left: 4, bottom: 8 }} barCategoryGap="24%">
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="name" tick={{ fill: axisColor, fontSize: 12 }} axisLine={{ stroke: gridColor }} tickLine={false} />
                <YAxis tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => formatINRCompact(Number(v)).replace('₹', '')} />
                <Tooltip contentStyle={tooltipStyle} formatter={(value) => [formatINRDec(Number(value)), 'Pending AR']} />
                <Bar
                  dataKey="amount"
                  radius={[6, 6, 0, 0]}
                  className="cursor-pointer"
                  onClick={(data) => {
                    const clickedBucket = (data as { payload?: { bucket?: AgeingBucket } })?.payload?.bucket;
                    if (clickedBucket) onFilterBucket(clickedBucket);
                  }}
                >
                  {bucketChartData.map((entry) => (
                    <Cell key={entry.bucket} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="xl:col-span-5 bg-white dark:bg-[#0E1626] border border-slate-200 dark:border-slate-800/90 rounded-xl p-5 flex flex-col">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Top Debtors &amp; Pending Parties
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-4">
            Click to view breakdown &amp; send WhatsApp reminder.
          </p>

          {stats.topParties.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-sm text-slate-500 py-8">
              All Debtors &amp; Pending balances are settled.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800/80 flex-1">
              {stats.topParties.map((p, idx) => {
                const meta = getBucketMeta(getAgeingBucket(p.maxDays));
                return (
                  <button
                    key={p.partyName}
                    type="button"
                    onClick={() => onOpenParty(p.partyName)}
                    className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-800/40 px-2 -mx-2 rounded-lg transition-colors cursor-pointer group"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        <span className="font-mono text-xs text-slate-400 mr-1.5">{idx + 1}.</span>
                        {p.partyName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {Array.from(p.types).join(' & ')} ·{' '}
                        <span className={meta.textClass}>{p.maxDays}d</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-sm font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                        {formatINRDec(p.amount)}
                      </span>
                      <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-blue-400" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Date-wise Cash Flow Trend */}
      <section className="bg-white dark:bg-[#0E1626] border border-slate-200 dark:border-slate-800/90 rounded-xl p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Date-wise Cash &amp; PhonePe Trend
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Grows automatically as you create each new day sheet (e.g., 19 Dec, 20 Dec).
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <span className="text-emerald-400 font-medium">Cash In</span>
            <span className="text-cyan-400 font-medium">PhonePe</span>
            <span className="text-rose-400 font-medium">Cash Out</span>
            <span className="text-blue-400 font-medium">Net Cash</span>
          </div>
        </div>

        <div className="h-64 w-full">
          {stats.trend.length === 0 ? (
            <div className="h-full flex items-center justify-center text-sm text-slate-500">
              Create your first daily sheet to populate cash trends.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={stats.trend} margin={{ top: 8, right: 12, left: 4, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 12 }} axisLine={{ stroke: gridColor }} tickLine={false} />
                <YAxis tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => formatINRCompact(Number(v)).replace('₹', '')} />
                <Tooltip contentStyle={tooltipStyle} formatter={(value, name) => [formatINRDec(Number(value)), String(name)]} />
                <Bar dataKey="cashIn" name="Cash In" fill="#10B981" radius={[4, 4, 0, 0]} maxBarSize={32} />
                <Bar dataKey="phonePe" name="PhonePe" fill="#06B6D4" radius={[4, 4, 0, 0]} maxBarSize={32} />
                <Bar dataKey="cashOut" name="Cash Out" fill="#F43F5E" radius={[4, 4, 0, 0]} maxBarSize={32} />
                <Line type="monotone" dataKey="netCash" name="Net Cash" stroke="#3B82F6" strokeWidth={2} dot={{ r: 3, fill: '#3B82F6' }} />
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>
    </div>
  );
};
