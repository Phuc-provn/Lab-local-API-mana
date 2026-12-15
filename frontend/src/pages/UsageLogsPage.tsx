import React, { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  FlaskConical,
  Play,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import { keysApi, labApi, logsApi, servicesApi, type LabTestResult } from '../lib/api';
import { formatDateTime } from '../lib/format';
import type { ApiKey, ApiService, ApiUsageLog } from '../types/api';
import { HttpStatusBadge, MethodBadge } from '../components/Badge';
import { EmptyState } from '../components/EmptyState';

const PAGE_SIZE = 25;

export const UsageLogsPage: React.FC = () => {
  const { t, locale } = useI18n();
  const location = useLocation();
  const initialTestKey =
    (location.state as { testApiKey?: string } | null)?.testApiKey || '';

  // Built-in API Key Tester state
  const [testRawKey, setTestRawKey] = useState(initialTestKey);
  const [testEndpoint, setTestEndpoint] = useState<string>('/api/v1/lab/test');
  const [testSubpath, setTestSubpath] = useState<string>('');
  const [testMethod, setTestMethod] = useState<'GET' | 'POST'>('GET');
  const [testBodyJson, setTestBodyJson] = useState<string>('{}');
  const [services, setServices] = useState<ApiService[]>([]);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<LabTestResult | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  // Usage Logs Table state
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [logs, setLogs] = useState<ApiUsageLog[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [selectedKeyId, setSelectedKeyId] = useState('');
  const [methodFilter, setMethodFilter] = useState('');
  const [statusGroup, setStatusGroup] = useState<'' | '2xx' | '4xx' | '5xx'>('');
  const [endpointFilter, setEndpointFilter] = useState('');

  useEffect(() => {
    keysApi
      .list()
      .then(setKeys)
      .catch(() => {});
    servicesApi
      .list(false)
      .then(setServices)
      .catch(() => {});
  }, []);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await logsApi.list({
        api_key_id: selectedKeyId || undefined,
        method: methodFilter || undefined,
        status_group: statusGroup,
        endpoint: endpointFilter.trim() || undefined,
        limit: PAGE_SIZE,
        offset,
      });
      setLogs(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load usage logs.');
    } finally {
      setLoading(false);
    }
  }, [selectedKeyId, methodFilter, statusGroup, endpointFilter, offset]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadLogs();
    }, 120);
    return () => clearTimeout(timer);
  }, [loadLogs]);

  const isGatewaySelected = testEndpoint.startsWith('/api/v1/gateway/');

  const handleSelectEndpoint = (val: string) => {
    setTestEndpoint(val);
    if (!val.startsWith('/api/v1/gateway/')) return;
    const svc = services.find((s) => s.gateway_path === val);
    if (!svc) return;
    if (svc.provider_type === 'gemini') {
      setTestMethod('POST');
      setTestSubpath('/v1beta/models/gemini-2.5-flash:generateContent');
      setTestBodyJson(
        JSON.stringify(
          { contents: [{ parts: [{ text: 'Hello Gemini! Reply in one short sentence.' }] }] },
          null,
          2
        )
      );
    } else if (svc.provider_type === 'openai' || svc.provider_type === 'openrouter') {
      setTestMethod('POST');
      setTestSubpath('/v1/chat/completions');
      setTestBodyJson(
        JSON.stringify(
          {
            model: svc.provider_type === 'openrouter' ? 'google/gemini-2.5-flash' : 'gpt-4o-mini',
            messages: [{ role: 'user', content: 'Hello! Reply in one short sentence.' }],
          },
          null,
          2
        )
      );
    } else if (svc.provider_type === 'anthropic') {
      setTestMethod('POST');
      setTestSubpath('/v1/messages');
      setTestBodyJson(
        JSON.stringify(
          {
            model: 'claude-3-5-haiku-latest',
            max_tokens: 128,
            messages: [{ role: 'user', content: 'Hello Claude! Reply in one short sentence.' }],
          },
          null,
          2
        )
      );
    }
  };

  const handleRunTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testRawKey.trim()) return;
    setTesting(true);
    setTestError(null);
    try {
      const method: 'GET' | 'POST' =
        testEndpoint === '/api/v1/lab/echo'
          ? 'POST'
          : isGatewaySelected
            ? testMethod
            : 'GET';
      const cleanedSub = testSubpath.trim().replace(/^\/+/, '');
      const fullEndpoint =
        isGatewaySelected && cleanedSub ? `${testEndpoint}/${cleanedSub}` : testEndpoint;

      let parsedPayload: Record<string, unknown> = {
        source: 'labkey-console-tester',
        check: 'live-tracking',
      };
      if (isGatewaySelected && method === 'POST' && testBodyJson.trim()) {
        try {
          parsedPayload = JSON.parse(testBodyJson);
        } catch {
          setTestError('Invalid JSON payload.');
          setTesting(false);
          return;
        }
      }

      const result = await labApi.testKey(testRawKey, fullEndpoint, method, parsedPayload);
      setTestResult(result);
      setTimeout(() => {
        setOffset(0);
        loadLogs();
      }, 250);
    } catch (err) {
      setTestError(err instanceof Error ? err.message : 'Test request failed.');
    } finally {
      setTesting(false);
    }
  };

  const showingFrom = total === 0 ? 0 : offset + 1;
  const showingTo = Math.min(offset + PAGE_SIZE, total);

  return (
    <div className="space-y-6">
      {/* Built-in Test Key Widget */}
      <div className="rounded-xl border border-zinc-200 bg-white p-5">
        <div className="mb-4 flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
            <FlaskConical className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">{t('logs.tester.title')}</h2>
            <p className="text-xs text-zinc-500">{t('logs.tester.desc')}</p>
          </div>
        </div>

        <form onSubmit={handleRunTest} className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="md:col-span-6">
            <input
              type="password"
              required
              value={testRawKey}
              onChange={(e) => setTestRawKey(e.target.value)}
              placeholder={t('logs.tester.placeholder')}
              className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 font-mono text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>
          <div className="md:col-span-4">
            <select
              value={testEndpoint}
              onChange={(e) => handleSelectEndpoint(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-800 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            >
              <optgroup label={t('services.tester.generalGroup')}>
                <option value="/api/v1/lab/test">GET /api/v1/lab/test</option>
                <option value="/api/v1/lab/echo">POST /api/v1/lab/echo</option>
              </optgroup>
              {services.length > 0 && (
                <optgroup label={t('services.tester.scopedGroup')}>
                  {services.map((svc) => (
                    <option key={svc.id} value={`/api/v1/lab/services/${svc.slug}/test`}>
                      GET /services/{svc.slug}/test — {svc.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {services.some((s) => s.has_upstream) && (
                <optgroup label={t('services.tester.gatewayGroup')}>
                  {services
                    .filter((s) => s.has_upstream)
                    .map((svc) => (
                      <option key={`gw-${svc.id}`} value={svc.gateway_path}>
                        PROXY {svc.gateway_path} — {svc.name}
                      </option>
                    ))}
                </optgroup>
              )}
            </select>
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={testing || !testRawKey.trim()}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-zinc-800 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              {testing ? t('logs.tester.sending') : t('logs.tester.send')}
            </button>
          </div>
          {isGatewaySelected && (
            <>
              <div className="md:col-span-2">
                <select
                  value={testMethod}
                  onChange={(e) => setTestMethod(e.target.value as 'GET' | 'POST')}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-800 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="GET">GET</option>
                  <option value="POST">POST</option>
                </select>
              </div>
              <div className="md:col-span-10">
                <input
                  type="text"
                  value={testSubpath}
                  onChange={(e) => setTestSubpath(e.target.value)}
                  placeholder={t('services.tester.subpathPlaceholder')}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>
              {testMethod === 'POST' && (
                <div className="md:col-span-12">
                  <textarea
                    rows={3}
                    value={testBodyJson}
                    onChange={(e) => setTestBodyJson(e.target.value)}
                    placeholder='{"contents":[{"parts":[{"text":"Hello!"}]}]}'
                    className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 font-mono text-xs text-zinc-900 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  />
                </div>
              )}
            </>
          )}
        </form>

        {testError && (
          <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {testError}
          </div>
        )}

        {testResult && (
          <div className="mt-4 rounded-lg border border-zinc-200 bg-zinc-50 p-3.5">
            <div className="mb-2 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <HttpStatusBadge code={testResult.status} />
                <span className="font-medium text-zinc-700">
                  {testResult.ok ? t('logs.tester.ok') : t('logs.tester.rejected')}
                </span>
              </div>
              <span className="font-mono tabular-nums text-zinc-500">
                {t('logs.tester.roundTrip', { ms: testResult.elapsedMs })}
              </span>
            </div>
            <pre className="max-h-44 overflow-auto rounded-md border border-zinc-200 bg-zinc-900 p-3 font-mono text-[11px] leading-relaxed text-zinc-100">
              {typeof testResult.data === 'string'
                ? testResult.data
                : JSON.stringify(testResult.data, null, 2)}
            </pre>
          </div>
        )}
      </div>

      {/* Filters Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <select
            value={selectedKeyId}
            onChange={(e) => {
              setSelectedKeyId(e.target.value);
              setOffset(0);
            }}
            className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs text-zinc-700 focus:border-indigo-500 focus:outline-none"
          >
            <option value="">{t('logs.filter.allKeys')}</option>
            {keys.map((k) => (
              <option key={k.id} value={k.id}>
                {k.name} ({k.key_prefix})
              </option>
            ))}
          </select>

          <select
            value={methodFilter}
            onChange={(e) => {
              setMethodFilter(e.target.value);
              setOffset(0);
            }}
            className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs text-zinc-700 focus:border-indigo-500 focus:outline-none"
          >
            <option value="">{t('logs.filter.allMethods')}</option>
            <option value="GET">GET</option>
            <option value="POST">POST</option>
            <option value="PUT">PUT</option>
            <option value="PATCH">PATCH</option>
            <option value="DELETE">DELETE</option>
          </select>

          <select
            value={statusGroup}
            onChange={(e) => {
              setStatusGroup(e.target.value as '' | '2xx' | '4xx' | '5xx');
              setOffset(0);
            }}
            className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs text-zinc-700 focus:border-indigo-500 focus:outline-none"
          >
            <option value="">{t('logs.filter.allStatus')}</option>
            <option value="2xx">{t('logs.filter.2xx')}</option>
            <option value="4xx">{t('logs.filter.4xx')}</option>
            <option value="5xx">{t('logs.filter.5xx')}</option>
          </select>

          <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={endpointFilter}
              onChange={(e) => {
                setEndpointFilter(e.target.value);
                setOffset(0);
              }}
              placeholder={t('logs.filter.endpointPlaceholder')}
              className="w-full rounded-lg border border-zinc-200 bg-white py-1.5 pl-8 pr-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={loadLogs}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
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

      {/* Logs Table */}
      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
        {logs.length === 0 && !loading ? (
          <EmptyState
            icon={Activity}
            title={t('logs.emptyTitle')}
            description={t('logs.emptyDesc')}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-zinc-200 text-left text-xs">
                <thead className="bg-zinc-50/80 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                  <tr>
                    <th className="px-4 py-3">{t('logs.col.timestamp')}</th>
                    <th className="px-4 py-3">{t('logs.col.key')}</th>
                    <th className="px-4 py-3">{t('logs.col.method')}</th>
                    <th className="px-4 py-3">{t('logs.col.endpoint')}</th>
                    <th className="px-4 py-3">{t('logs.col.model')}</th>
                    <th className="px-4 py-3">{t('logs.col.status')}</th>
                    <th className="px-4 py-3 text-right">{t('logs.col.cost')}</th>
                    <th className="px-4 py-3 text-right">{t('logs.col.latency')}</th>
                    <th className="px-4 py-3">{t('logs.col.ip')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 bg-white">
                  {logs.map((log) => (
                    <tr key={log.id} className="transition hover:bg-zinc-50/70">
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums text-zinc-600">
                        {formatDateTime(log.timestamp, locale)}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-zinc-900">{log.api_key_name}</p>
                        <p className="font-mono text-[11px] text-zinc-400">
                          {log.api_key_prefix} · {log.owner_name}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <MethodBadge method={log.method} />
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-zinc-700">
                        {log.endpoint}
                      </td>
                      <td className="px-4 py-3">
                        {log.model_name || log.input_tokens > 0 || log.output_tokens > 0 ? (
                          <div>
                            <p className="font-mono text-[11px] font-medium text-zinc-800">
                              {log.model_name || log.service_slug || '—'}
                            </p>
                            <p className="font-mono text-[10px] tabular-nums text-zinc-400">
                              {log.input_tokens.toLocaleString()} in /{' '}
                              {log.output_tokens.toLocaleString()} out
                            </p>
                          </div>
                        ) : (
                          <span className="text-zinc-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <HttpStatusBadge code={log.status_code} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono tabular-nums text-zinc-700">
                        {log.cost_usd > 0 ? `$${log.cost_usd.toFixed(4)}` : '—'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono tabular-nums text-zinc-700">
                        {log.response_time_ms.toFixed(1)} ms
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-zinc-500">
                        {log.ip_address || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="flex items-center justify-between border-t border-zinc-200 bg-zinc-50/60 px-4 py-3 text-xs text-zinc-600">
              <span className="tabular-nums">
                {t('logs.pagination', {
                  from: showingFrom,
                  to: showingTo,
                  total: total.toLocaleString(locale),
                })}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={offset === 0}
                  onClick={() => setOffset((prev) => Math.max(0, prev - PAGE_SIZE))}
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 py-1 font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  {t('common.prev')}
                </button>
                <button
                  type="button"
                  disabled={offset + PAGE_SIZE >= total}
                  onClick={() => setOffset((prev) => prev + PAGE_SIZE)}
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 py-1 font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-40"
                >
                  {t('common.next')}
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
