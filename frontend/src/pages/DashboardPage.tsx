import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  ArrowUpRight,
  Clock,
  DollarSign,
  Inbox,
  KeyRound,
  RefreshCw,
} from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import { analyticsApi } from '../lib/api';
import { formatShortDate, formatUsd } from '../lib/format';
import type { AnalyticsOverview } from '../types/api';
import { AdminBillingAlerts } from '../components/AdminBillingAlerts';

const RANGE_OPTIONS = [
  { label: '7D', value: 7 },
  { label: '14D', value: 14 },
  { label: '30D', value: 30 },
];

export const DashboardPage: React.FC = () => {
  const { t, locale } = useI18n();
  const [days, setDays] = useState(14);
  const [data, setData] = useState<AnalyticsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rankTab, setRankTab] = useState<'keys' | 'members'>('keys');

  const fetchOverview = useCallback(
    async (silent = false) => {
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const res = await analyticsApi.overview(days);
        setData(res);
      } catch (err) {
        if (!silent) {
          setError(err instanceof Error ? err.message : 'Failed to load analytics.');
        }
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [days]
  );

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  // Silent live refresh every 10s so spend & request KPIs stay fresh
  useEffect(() => {
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchOverview(true);
      }
    }, 10_000);
    return () => clearInterval(interval);
  }, [fetchOverview]);

  const kpis = data?.kpis;

  const chartSeries = (data?.requests_over_time ?? []).map((pt) => ({
    ...pt,
    label: formatShortDate(pt.date, locale),
  }));

  const barData =
    rankTab === 'keys'
      ? (data?.top_keys ?? []).map((k) => ({
          name: k.key_name.length > 18 ? `${k.key_name.slice(0, 18)}…` : k.key_name,
          fullName: k.key_name,
          sublabel: `${k.key_prefix} · ${k.owner_name}`,
          requests: k.request_count,
          meta: t('dashboard.top.msAvg', { ms: k.avg_response_time_ms }),
        }))
      : (data?.top_members ?? []).map((m) => ({
          name: m.full_name.length > 18 ? `${m.full_name.slice(0, 18)}…` : m.full_name,
          fullName: m.full_name,
          sublabel: m.email,
          requests: m.request_count,
          meta:
            m.key_count === 1
              ? t('dashboard.top.keySingular', { count: m.key_count })
              : t('dashboard.top.keyPlural', { count: m.key_count }),
        }));

  return (
    <div className="space-y-6">
      <AdminBillingAlerts />

      {/* Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-zinc-200 bg-white p-0.5">
          {RANGE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setDays(opt.value)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                days === opt.value
                  ? 'bg-zinc-900 text-white'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              {t('dashboard.rangeLabel', { label: opt.label })}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => fetchOverview(false)}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          {t('common.refresh')}
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          {error}
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <div className="rounded-xl border border-zinc-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-500">
              {t('dashboard.kpi.monthlySpend')}
            </span>
            <DollarSign className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2.5 font-mono text-2xl font-semibold tracking-tight tabular-nums text-zinc-900">
            {kpis ? formatUsd(kpis.total_spend_month_usd) : '—'}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            {kpis
              ? kpis.lab_monthly_budget_cap_usd
                ? t('dashboard.kpi.ofMonthlyCap', {
                    cap: kpis.lab_monthly_budget_cap_usd.toFixed(0),
                  })
                : t('dashboard.kpi.tokensProcessed', {
                    tokens: kpis.total_tokens_period.toLocaleString(locale),
                    days,
                  })
              : t('common.loading')}
          </p>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-500">
              {t('dashboard.kpi.activeKeys')}
            </span>
            <KeyRound className="h-4 w-4 text-zinc-400" />
          </div>
          <p className="mt-2.5 text-2xl font-semibold tracking-tight tabular-nums text-zinc-900">
            {kpis ? kpis.total_active_keys.toLocaleString(locale) : '—'}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            {kpis
              ? t('dashboard.kpi.totalIssued', { count: kpis.total_keys })
              : t('common.loading')}
          </p>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-500">
              {t('dashboard.kpi.requestsToday')}
            </span>
            <Activity className="h-4 w-4 text-zinc-400" />
          </div>
          <p className="mt-2.5 text-2xl font-semibold tracking-tight tabular-nums text-zinc-900">
            {kpis ? kpis.total_requests_today.toLocaleString(locale) : '—'}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            {kpis
              ? t('dashboard.kpi.errorRate', { rate: kpis.error_rate_percent, days })
              : t('common.loading')}
          </p>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-500">
              {t('dashboard.kpi.avgLatency')}
            </span>
            <Clock className="h-4 w-4 text-zinc-400" />
          </div>
          <p className="mt-2.5 text-2xl font-semibold tracking-tight tabular-nums text-zinc-900">
            {kpis ? `${kpis.avg_response_time_ms} ms` : '—'}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            {t('dashboard.kpi.rollingMean', { days })}
          </p>
        </div>

        <Link
          to="/requests"
          className="group rounded-xl border border-zinc-200 bg-white p-5 transition hover:border-zinc-300"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-500">
              {t('dashboard.kpi.pendingRequests')}
            </span>
            <Inbox className="h-4 w-4 text-zinc-400 group-hover:text-indigo-600" />
          </div>
          <div className="mt-2.5 flex items-baseline justify-between">
            <p className="text-2xl font-semibold tracking-tight tabular-nums text-zinc-900">
              {kpis ? kpis.pending_requests.toLocaleString(locale) : '—'}
            </p>
            <ArrowUpRight className="h-4 w-4 text-zinc-400 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-indigo-600" />
          </div>
          <p className="mt-1 text-xs text-zinc-500">{t('dashboard.kpi.awaitingReview')}</p>
        </Link>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Requests Over Time */}
        <div className="rounded-xl border border-zinc-200 bg-white p-5 lg:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900">
                {t('dashboard.chart.trafficTitle')}
              </h2>
              <p className="text-xs text-zinc-500">{t('dashboard.chart.trafficSubtitle')}</p>
            </div>
            <div className="flex items-center gap-4 text-xs text-zinc-500">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-indigo-600" />
                {t('dashboard.chart.legendTotal')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-rose-500" />
                {t('dashboard.chart.legendErrors')}
              </span>
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartSeries} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="reqFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.14} />
                    <stop offset="95%" stopColor="#4f46e5" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f4f4f5" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#71717a' }}
                  axisLine={{ stroke: '#e4e4e7' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#71717a' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#e4e4e7',
                    borderRadius: '8px',
                    fontSize: '12px',
                    boxShadow: '0 4px 12px rgba(0,0,0,0.06)',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="requests"
                  name={t('dashboard.chart.seriesRequests')}
                  stroke="#4f46e5"
                  strokeWidth={2}
                  fill="url(#reqFill)"
                />
                <Area
                  type="monotone"
                  dataKey="errors"
                  name={t('dashboard.chart.seriesErrors')}
                  stroke="#f43f5e"
                  strokeWidth={1.5}
                  fill="none"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Top Keys / Top Members */}
        <div className="flex flex-col rounded-xl border border-zinc-200 bg-white p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900">{t('dashboard.top.title')}</h2>
              <p className="text-xs text-zinc-500">
                {t('dashboard.top.subtitle', { days })}
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setRankTab('keys')}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  rankTab === 'keys'
                    ? 'bg-white text-zinc-900 shadow-sm'
                    : 'text-zinc-500 hover:text-zinc-800'
                }`}
              >
                {t('dashboard.top.tabKeys')}
              </button>
              <button
                type="button"
                onClick={() => setRankTab('members')}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  rankTab === 'members'
                    ? 'bg-white text-zinc-900 shadow-sm'
                    : 'text-zinc-500 hover:text-zinc-800'
                }`}
              >
                {t('dashboard.top.tabMembers')}
              </button>
            </div>
          </div>

          {barData.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
              <p className="text-xs font-medium text-zinc-600">{t('dashboard.top.emptyTitle')}</p>
              <p className="mt-1 text-xs text-zinc-400">{t('dashboard.top.emptyDesc')}</p>
              <Link
                to="/logs"
                className="mt-3 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
              >
                {t('dashboard.top.openTester')}
              </Link>
            </div>
          ) : (
            <div className="flex flex-1 flex-col justify-between gap-4">
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={barData.slice(0, 5)}
                    layout="vertical"
                    margin={{ top: 0, right: 16, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#f4f4f5" horizontal={false} />
                    <XAxis
                      type="number"
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: '#71717a' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={96}
                      tick={{ fontSize: 11, fill: '#3f3f46' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#ffffff',
                        borderColor: '#e4e4e7',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar
                      dataKey="requests"
                      name={t('dashboard.chart.seriesRequests')}
                      fill="#4f46e5"
                      radius={[0, 4, 4, 0]}
                      barSize={16}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="divide-y divide-zinc-100 border-t border-zinc-100 pt-2">
                {barData.slice(0, 5).map((item, idx) => (
                  <div key={idx} className="flex items-center justify-between py-1.5 text-xs">
                    <div className="min-w-0 pr-2">
                      <p className="truncate font-medium text-zinc-800">{item.fullName}</p>
                      <p className="truncate font-mono text-[11px] text-zinc-400">
                        {item.sublabel}
                      </p>
                    </div>
                    <div className="shrink-0 text-right tabular-nums">
                      <p className="font-semibold text-zinc-900">{item.requests}</p>
                      <p className="text-[11px] text-zinc-400">{item.meta}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
