import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  CreditCard,
  ExternalLink,
  Info,
  Lock,
  Pencil,
  Plus,
  Power,
  Radio,
  RefreshCw,
  Server,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { servicesApi } from '../lib/api';
import type { ApiService, ProviderType, UpstreamProbeResult } from '../types/api';
import { AdminBillingAlerts } from '../components/AdminBillingAlerts';
import { ApprovalPinInput, SecureSecretInput } from '../components/BudgetPicker';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';
import { ServiceCategoryBadge } from '../components/ServiceScopePicker';

const CATEGORIES = ['llm', 'image', 'audio', 'general'] as const;
const PROVIDER_TYPES: ProviderType[] = ['openai', 'anthropic', 'gemini', 'custom'];

const PROVIDER_DEFAULTS: Record<
  ProviderType,
  { url: string; header: string; prefix: string; cat: string }
> = {
  openai: { url: 'https://api.openai.com', header: 'Authorization', prefix: 'Bearer ', cat: 'llm' },
  anthropic: { url: 'https://api.anthropic.com', header: 'x-api-key', prefix: '', cat: 'llm' },
  gemini: {
    url: 'https://generativelanguage.googleapis.com',
    header: 'x-goog-api-key',
    prefix: '',
    cat: 'llm',
  },
  openrouter: {
    url: 'https://openrouter.ai/api',
    header: 'Authorization',
    prefix: 'Bearer ',
    cat: 'aggregator',
  },
  custom: { url: '', header: 'Authorization', prefix: 'Bearer ', cat: 'general' },
};

const PROVIDER_BILLING_PORTALS: Partial<Record<ProviderType, string>> = {
  openai: 'https://platform.openai.com/settings/organization/billing/overview',
  anthropic: 'https://console.anthropic.com/settings/billing',
  gemini: 'https://console.cloud.google.com/billing',
};

export const ServicesPage: React.FC = () => {
  const { user, isAdmin, isManagerOrAdmin } = useAuth();
  const { t } = useI18n();
  const [services, setServices] = useState<ApiService[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Add / Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ApiService | null>(null);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [category, setCategory] = useState<string>('llm');
  const [providerType, setProviderType] = useState<ProviderType>('openai');
  const [endpointPrefix, setEndpointPrefix] = useState('');
  const [description, setDescription] = useState('');
  const [upstreamUrl, setUpstreamUrl] = useState('');
  const [timeoutSeconds, setTimeoutSeconds] = useState('30');
  const [authHeader, setAuthHeader] = useState('');
  const [authPrefix, setAuthPrefix] = useState('');
  const [authSecret, setAuthSecret] = useState('');
  const [clearSecret, setClearSecret] = useState(false);
  const [secretPin, setSecretPin] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Delete modal & probes & copy states
  const [deleteTarget, setDeleteTarget] = useState<ApiService | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [probingId, setProbingId] = useState<string | null>(null);
  const [probeResults, setProbeResults] = useState<Record<string, UpstreamProbeResult>>({});

  const loadServices = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await servicesApi.list(isManagerOrAdmin);
      setServices(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load API services.');
    } finally {
      setLoading(false);
    }
  }, [isManagerOrAdmin]);

  useEffect(() => {
    loadServices();
  }, [loadServices]);

  const openCreateModal = () => {
    setEditing(null);
    setName('');
    setSlug('');
    setCategory('llm');
    setProviderType('openai');
    setEndpointPrefix('/api/v1/gateway/');
    setDescription('');
    setUpstreamUrl('https://api.openai.com');
    setTimeoutSeconds('60');
    setAuthHeader('Authorization');
    setAuthPrefix('Bearer ');
    setAuthSecret('');
    setClearSecret(false);
    setSecretPin('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (svc: ApiService) => {
    setEditing(svc);
    setName(svc.name);
    setSlug(svc.slug);
    setCategory(svc.category);
    setProviderType(svc.provider_type || 'custom');
    setEndpointPrefix(svc.endpoint_prefix);
    setDescription(svc.description || '');
    setUpstreamUrl(svc.upstream_url || '');
    setTimeoutSeconds(String(svc.timeout_seconds || 30));
    setAuthHeader(svc.upstream_auth_header || '');
    setAuthPrefix(svc.upstream_auth_prefix || '');
    setAuthSecret('');
    setClearSecret(false);
    setSecretPin('');
    setFormError(null);
    setModalOpen(true);
  };

  const handleSlugChange = (val: string) => {
    const cleaned = val.toLowerCase().replace(/[^a-z0-9_-]/g, '');
    setSlug(cleaned);
    if (!editing) {
      setEndpointPrefix(`/api/v1/gateway/${cleaned}`);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const parsedTimeout = Math.max(1, Math.min(600, Number(timeoutSeconds) || 30));
      if (editing) {
        const trimmedUrl = upstreamUrl.trim();
        await servicesApi.update(editing.id, {
          name: name.trim(),
          category,
          provider_type: providerType,
          endpoint_prefix: endpointPrefix.trim(),
          description: description.trim(),
          upstream_url: trimmedUrl || undefined,
          clear_upstream_url: !trimmedUrl,
          upstream_auth_header: authHeader.trim(),
          upstream_auth_prefix: authPrefix,
          upstream_auth_secret: authSecret.trim() || undefined,
          clear_upstream_secret: clearSecret,
          timeout_seconds: parsedTimeout,
          approval_pin: secretPin || undefined,
        });
      } else {
        await servicesApi.create({
          name: name.trim(),
          slug: slug.trim(),
          category,
          provider_type: providerType,
          endpoint_prefix: endpointPrefix.trim(),
          description: description.trim() || undefined,
          upstream_url: upstreamUrl.trim() || undefined,
          upstream_auth_header: authHeader.trim() || undefined,
          upstream_auth_prefix: authPrefix || undefined,
          upstream_auth_secret: authSecret.trim() || undefined,
          timeout_seconds: parsedTimeout,
          approval_pin: secretPin || undefined,
        });
      }
      setModalOpen(false);
      await loadServices();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save API service.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (svc: ApiService) => {
    setTogglingId(svc.id);
    setError(null);
    try {
      const updated = await servicesApi.update(svc.id, { is_active: !svc.is_active });
      setServices((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update service status.');
    } finally {
      setTogglingId(null);
    }
  };

  const handleProbe = async (svc: ApiService) => {
    setProbingId(svc.id);
    try {
      const res = await servicesApi.probe(svc.id);
      setProbeResults((prev) => ({ ...prev, [svc.id]: res }));
    } catch (err) {
      setProbeResults((prev) => ({
        ...prev,
        [svc.id]: {
          reachable: false,
          status_code: null,
          latency_ms: 0,
          detail: err instanceof Error ? err.message : 'Probe failed',
        },
      }));
    } finally {
      setProbingId(null);
    }
  };

  const handleCopyGateway = async (svc: ApiService) => {
    const fullUrl = `${window.location.origin}${svc.gateway_path}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedId(svc.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Ignore clipboard restriction
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await servicesApi.remove(deleteTarget.id);
      setServices((prev) => prev.filter((s) => s.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete API service.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <AdminBillingAlerts />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-zinc-500">{t('route.services.subtitle')}</p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadServices}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {t('common.refresh')}
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" />
              {t('services.addBtn')}
            </button>
          )}
        </div>
      </div>

      {isAdmin && (
        <div className="flex items-start gap-2.5 rounded-xl border border-zinc-200 bg-zinc-50/90 px-4 py-3 text-xs text-zinc-700">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
          <p className="leading-relaxed">{t('billing.autoReloadTip')}</p>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
        {services.length === 0 && !loading ? (
          <EmptyState
            icon={Server}
            title={t('services.emptyTitle')}
            description={t('services.emptyDesc')}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-zinc-200 text-left text-xs">
              <thead className="bg-zinc-50/80 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                <tr>
                  <th className="px-4 py-3">{t('services.col.service')}</th>
                  <th className="px-4 py-3">{t('services.col.category')}</th>
                  <th className="px-4 py-3">{t('services.col.gateway')}</th>
                  <th className="px-4 py-3">{t('services.col.keys')}</th>
                  <th className="px-4 py-3">{t('services.col.status')}</th>
                  {isAdmin && <th className="px-4 py-3 text-right">{t('services.col.actions')}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 bg-white">
                {services.map((svc) => {
                  const probe = probeResults[svc.id];
                  return (
                    <tr key={svc.id} className="align-top transition hover:bg-zinc-50/70">
                      <td className="max-w-xs px-4 py-3.5">
                        <p className="font-medium text-zinc-900">{svc.name}</p>
                        <p className="mt-0.5 font-mono text-[11px] text-zinc-400">{svc.slug}</p>
                        {svc.description && (
                          <p className="mt-1 text-zinc-500">{svc.description}</p>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <ServiceCategoryBadge category={svc.category} />
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-1.5">
                            <code className="rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 font-mono text-[11px] text-zinc-800">
                              {svc.gateway_path}
                            </code>
                            <button
                              type="button"
                              onClick={() => handleCopyGateway(svc)}
                              title={
                                copiedId === svc.id
                                  ? t('services.gateway.copiedUrl')
                                  : t('services.gateway.copyUrl')
                              }
                              className="rounded p-1 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700"
                            >
                              {copiedId === svc.id ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>

                          {svc.has_upstream ? (
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500">
                              {svc.upstream_url && (
                                <span className="font-mono text-zinc-600">
                                  → {svc.upstream_url}
                                </span>
                              )}
                              <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] text-zinc-600">
                                {svc.timeout_seconds}s
                              </span>
                              {svc.has_upstream_secret && (
                                <span
                                  title={t('services.gateway.vaultLocked')}
                                  className="inline-flex items-center gap-1 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700"
                                >
                                  <Lock className="h-2.5 w-2.5" />
                                  Vault
                                </span>
                              )}
                            </div>
                          ) : (
                            <p className="text-[11px] text-zinc-400">
                              {t('services.gateway.notLinked')}
                            </p>
                          )}

                          {probe && (
                            <p
                              className={`text-[11px] font-medium ${
                                probe.reachable ? 'text-emerald-700' : 'text-rose-600'
                              }`}
                            >
                              {probe.reachable
                                ? `✓ HTTP ${probe.status_code} · ${probe.latency_ms} ms`
                                : `✕ ${probe.detail}`}
                            </p>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 tabular-nums font-medium text-zinc-700">
                        {svc.key_count}
                      </td>
                      <td className="px-4 py-3.5">
                        {svc.is_active ? (
                          <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                            {t('status.active')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-md bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-600 ring-1 ring-inset ring-zinc-500/20">
                            <span className="h-1.5 w-1.5 rounded-full bg-zinc-400" />
                            {t('status.disabled')}
                          </span>
                        )}
                      </td>
                      {isAdmin && (
                        <td className="px-4 py-3.5">
                          <div className="flex items-center justify-end gap-1">
                            {PROVIDER_BILLING_PORTALS[svc.provider_type] && (
                              <a
                                href={PROVIDER_BILLING_PORTALS[svc.provider_type]}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={t('billing.portalTitle')}
                                className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
                              >
                                <CreditCard className="h-3 w-3" />
                                <span className="hidden xl:inline">{t('billing.portalBtn')}</span>
                                <ExternalLink className="h-2.5 w-2.5 text-zinc-400" />
                              </a>
                            )}
                            {svc.has_upstream && (
                              <button
                                type="button"
                                disabled={probingId === svc.id}
                                onClick={() => handleProbe(svc)}
                                className="rounded-md p-1.5 text-zinc-500 transition hover:bg-emerald-50 hover:text-emerald-700 disabled:opacity-40"
                                title={t('services.gateway.ping')}
                              >
                                <Radio
                                  className={`h-3.5 w-3.5 ${probingId === svc.id ? 'animate-pulse text-indigo-600' : ''}`}
                                />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditModal(svc)}
                              className="rounded-md p-1.5 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900"
                              title={t('services.modal.editTitle')}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={togglingId === svc.id}
                              onClick={() => handleToggleActive(svc)}
                              className={`rounded-md p-1.5 transition ${
                                svc.is_active
                                  ? 'text-zinc-500 hover:bg-amber-50 hover:text-amber-700'
                                  : 'text-emerald-600 hover:bg-emerald-50 hover:text-emerald-700'
                              }`}
                              title={svc.is_active ? t('status.disabled') : t('status.active')}
                            >
                              <Power className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(svc)}
                              className="rounded-md p-1.5 text-zinc-500 transition hover:bg-rose-50 hover:text-rose-600"
                              title={t('services.deleteModal.title')}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? t('services.modal.editTitle') : t('services.modal.addTitle')}
        description={editing ? t('services.modal.editDesc') : t('services.modal.addDesc')}
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSave} className="max-h-[75vh] space-y-4 overflow-y-auto pr-1">
          {formError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {formError}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700">
              {t('services.modal.nameLabel')}
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('services.modal.namePlaceholder')}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                {t('services.modal.slugLabel')}
              </label>
              <input
                type="text"
                required
                disabled={Boolean(editing)}
                minLength={2}
                pattern="^[a-z0-9][a-z0-9_-]*$"
                value={slug}
                onChange={(e) => handleSlugChange(e.target.value)}
                placeholder={t('services.modal.slugPlaceholder')}
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs text-zinc-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:bg-zinc-100 disabled:text-zinc-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                {t('services.modal.categoryLabel')}
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {t(`services.cat.${cat}`)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700">
              {t('services.modal.descLabel')}
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('services.modal.descPlaceholder')}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>

          {/* Reverse Proxy Gateway & Vault Section */}
          <div className="space-y-3 rounded-lg border border-zinc-200 bg-zinc-50/70 p-4">
            <div>
              <p className="text-xs font-semibold text-zinc-800">
                {t('services.gateway.sectionTitle')}
              </p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-500">
                {t('services.gateway.sectionHint')}
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                {t('services.providerTypeLabel')}
              </label>
              <select
                value={providerType}
                onChange={(e) => {
                  const pt = e.target.value as ProviderType;
                  setProviderType(pt);
                  if (!editing) {
                    const def = PROVIDER_DEFAULTS[pt];
                    setUpstreamUrl(def.url);
                    setAuthHeader(def.header);
                    setAuthPrefix(def.prefix);
                    setCategory(def.cat);
                  }
                }}
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-indigo-500 focus:outline-none"
              >
                {PROVIDER_TYPES.map((pt) => (
                  <option key={pt} value={pt}>
                    {t(`services.provider.${pt}`)}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  {t('services.gateway.upstreamUrlLabel')}
                </label>
                <input
                  type="url"
                  value={upstreamUrl}
                  onChange={(e) => setUpstreamUrl(e.target.value)}
                  placeholder={t('services.gateway.upstreamUrlPlaceholder')}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  {t('services.gateway.timeoutLabel')}
                </label>
                <input
                  type="number"
                  min={1}
                  max={600}
                  step={1}
                  value={timeoutSeconds}
                  onChange={(e) => setTimeoutSeconds(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  {t('services.gateway.authHeaderLabel')}
                </label>
                <input
                  type="text"
                  value={authHeader}
                  onChange={(e) => setAuthHeader(e.target.value)}
                  placeholder={t('services.gateway.authHeaderPlaceholder')}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  {t('services.gateway.authPrefixLabel')}
                </label>
                <input
                  type="text"
                  value={authPrefix}
                  onChange={(e) => setAuthPrefix(e.target.value)}
                  placeholder={t('services.gateway.authPrefixPlaceholder')}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                {t('services.gateway.secretLabel')}
              </label>
              <SecureSecretInput
                disabled={clearSecret}
                value={authSecret}
                onChange={setAuthSecret}
                placeholder={
                  editing?.has_upstream_secret
                    ? t('services.gateway.secretKeepPlaceholder')
                    : t('services.gateway.secretPlaceholder')
                }
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:bg-zinc-100"
              />
              {editing?.has_upstream_secret && (
                <label className="mt-1.5 flex cursor-pointer items-center gap-2 text-[11px] text-zinc-600">
                  <input
                    type="checkbox"
                    checked={clearSecret}
                    onChange={(e) => setClearSecret(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-zinc-300 text-rose-600 focus:ring-rose-500"
                  />
                  {t('services.gateway.clearSecret')}
                </label>
              )}
            </div>

            {(Boolean(authSecret.trim()) || clearSecret) && Boolean(user?.has_approval_pin) && (
              <ApprovalPinInput value={secretPin} onChange={setSecretPin} required />
            )}
          </div>

          <div className="flex justify-end gap-2 border-t border-zinc-200 pt-4">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-zinc-200 px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? t('services.modal.saving') : t('services.modal.save')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={t('services.deleteModal.title')}
      >
        {deleteTarget && (
          <div className="space-y-4">
            <p className="text-sm text-zinc-600">
              {t('services.deleteModal.desc', { name: deleteTarget.name })}
            </p>
            <div className="flex justify-end gap-2 border-t border-zinc-200 pt-4">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-zinc-200 px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDelete}
                className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-rose-700 disabled:opacity-50"
              >
                {t('services.deleteModal.submit')}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
