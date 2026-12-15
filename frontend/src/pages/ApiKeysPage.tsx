import React, { useCallback, useEffect, useState } from 'react';
import {
  DollarSign,
  KeyRound,
  Plus,
  Power,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
  UserCog,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { keysApi, securityApi, servicesApi, usersApi } from '../lib/api';
import { formatDate, formatDateTime, formatRelativeTime, formatUsd } from '../lib/format';
import type {
  ApiKey,
  ApiService,
  BudgetResetPeriod,
  SecurityPolicy,
  User,
  UserRole,
} from '../types/api';
import { KeyStatusBadge } from '../components/Badge';
import { ApprovalPinInput, BudgetPicker } from '../components/BudgetPicker';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';
import { SecretKeyModal } from '../components/SecretKeyModal';
import { ServiceScopePicker, ServiceTagList } from '../components/ServiceScopePicker';

export const ApiKeysPage: React.FC = () => {
  const { user, isAdmin, isManagerOrAdmin } = useAuth();
  const { t, locale } = useI18n();
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [services, setServices] = useState<ApiService[]>([]);
  const [policy, setPolicy] = useState<SecurityPolicy | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | 'active' | 'disabled' | 'expired'>('');

  // Create Modal (Admin)
  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createOwnerId, setCreateOwnerId] = useState('');
  const [createManagerId, setCreateManagerId] = useState('');
  const [createExpiryDays, setCreateExpiryDays] = useState<string>('90');
  const [createBudgetUsd, setCreateBudgetUsd] = useState<number | null>(20);
  const [createResetPeriod, setCreateResetPeriod] = useState<BudgetResetPeriod>('none');
  const [createRpm, setCreateRpm] = useState('60');
  const [createServiceIds, setCreateServiceIds] = useState<string[]>([]);
  const [createPin, setCreatePin] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // One-time Secret Key Display
  const [revealedKey, setRevealedKey] = useState<{ apiKey: ApiKey; rawKey: string } | null>(null);

  // Top-up Budget Modal
  const [topupTarget, setTopupTarget] = useState<ApiKey | null>(null);
  const [topupAddUsd, setTopupAddUsd] = useState<number | null>(10);
  const [topupNote, setTopupNote] = useState('');
  const [topupPin, setTopupPin] = useState('');
  const [topupErr, setTopupErr] = useState<string | null>(null);
  const [savingTopup, setSavingTopup] = useState(false);

  // Edit Scopes Modal
  const [scopesTarget, setScopesTarget] = useState<ApiKey | null>(null);
  const [selectedScopeIds, setSelectedScopeIds] = useState<string[]>([]);
  const [savingScopes, setSavingScopes] = useState(false);

  // Reassign Manager Modal
  const [reassignTarget, setReassignTarget] = useState<ApiKey | null>(null);
  const [selectedManagerId, setSelectedManagerId] = useState('');
  const [savingManager, setSavingManager] = useState(false);

  // Revoke Confirmation Modal
  const [revokeTarget, setRevokeTarget] = useState<ApiKey | null>(null);
  const [revoking, setRevoking] = useState(false);

  // Busy maps
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const presets = policy?.budget_presets ?? [1, 5, 10, 20, 50, 100];
  const managers = users.filter((u) => u.is_active && (u.role === 'admin' || u.role === 'manager'));

  const roleText = (r: UserRole) =>
    r === 'admin' ? t('role.admin') : r === 'manager' ? t('role.manager') : t('role.member');

  const loadKeys = useCallback(
    async (silent = false) => {
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const data = await keysApi.list({
          search: search.trim() || undefined,
          status: statusFilter,
        });
        setKeys(data);
      } catch (err) {
        if (!silent) {
          setError(err instanceof Error ? err.message : 'Failed to load API keys.');
        }
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [search, statusFilter]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      loadKeys();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadKeys]);

  // Silent live refresh every 10s so spend progress bars update automatically
  useEffect(() => {
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadKeys(true);
      }
    }, 10_000);
    return () => clearInterval(interval);
  }, [loadKeys]);

  useEffect(() => {
    servicesApi.list(false).then(setServices).catch(() => {});
    securityApi
      .getPolicy()
      .then((pol) => {
        setPolicy(pol);
        setCreateRpm(String(pol.default_rate_limit_rpm || 60));
      })
      .catch(() => {});

    if (!isManagerOrAdmin) return;
    usersApi
      .list()
      .then((list) => {
        setUsers(list);
        if (user) {
          setCreateOwnerId((prev) => prev || user.id);
          setCreateManagerId((prev) => prev || user.id);
        }
      })
      .catch(() => {});
  }, [isManagerOrAdmin, user]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setCreating(true);
    try {
      const res = await keysApi.create({
        name: createName.trim(),
        owner_id: createOwnerId,
        managed_by: createManagerId || undefined,
        expires_in_days: createExpiryDays === 'never' ? null : Number(createExpiryDays),
        service_ids: createServiceIds,
        provisioning_mode: 'gateway',
        budget_limit_usd: createBudgetUsd,
        budget_reset_period: createResetPeriod,
        rate_limit_rpm: Number(createRpm) || 60,
        approval_pin: createPin || undefined,
      });
      setCreateOpen(false);
      setCreateName('');
      setCreatePin('');
      setCreateServiceIds([]);
      setRevealedKey({ apiKey: res.api_key, rawKey: res.raw_key });
      await loadKeys();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Failed to create API key.');
    } finally {
      setCreating(false);
    }
  };

  const handleOpenTopup = (key: ApiKey) => {
    setTopupTarget(key);
    setTopupAddUsd(10);
    setTopupNote('');
    setTopupPin('');
    setTopupErr(null);
  };

  const handleConfirmTopup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topupTarget || !topupAddUsd || topupAddUsd <= 0) return;
    setSavingTopup(true);
    setTopupErr(null);
    try {
      const updated = await keysApi.topup(topupTarget.id, {
        add_usd: topupAddUsd,
        note: topupNote.trim() || undefined,
        approval_pin: topupPin || undefined,
      });
      setKeys((prev) => prev.map((k) => (k.id === updated.id ? updated : k)));
      setTopupTarget(null);
      setTopupPin('');
    } catch (err) {
      setTopupErr(err instanceof Error ? err.message : 'Failed to top up budget.');
    } finally {
      setSavingTopup(false);
    }
  };

  const handleToggleActive = async (key: ApiKey) => {
    setTogglingId(key.id);
    setError(null);
    try {
      const updated = await keysApi.update(key.id, { is_active: !key.is_active });
      setKeys((prev) => prev.map((k) => (k.id === key.id ? updated : k)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update key status.');
    } finally {
      setTogglingId(null);
    }
  };

  const handleOpenEditScopes = (key: ApiKey) => {
    setScopesTarget(key);
    setSelectedScopeIds((key.services ?? []).map((s) => s.id));
  };

  const handleSaveScopes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scopesTarget) return;
    setSavingScopes(true);
    try {
      const updated = await keysApi.update(scopesTarget.id, { service_ids: selectedScopeIds });
      setKeys((prev) => prev.map((k) => (k.id === updated.id ? updated : k)));
      setScopesTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update API scopes.');
    } finally {
      setSavingScopes(false);
    }
  };

  const handleOpenReassign = (key: ApiKey) => {
    setReassignTarget(key);
    setSelectedManagerId(key.managed_by || managers[0]?.id || '');
  };

  const handleSaveManager = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reassignTarget || !selectedManagerId) return;
    setSavingManager(true);
    try {
      const updated = await keysApi.update(reassignTarget.id, { managed_by: selectedManagerId });
      setKeys((prev) => prev.map((k) => (k.id === updated.id ? updated : k)));
      setReassignTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reassign manager.');
    } finally {
      setSavingManager(false);
    }
  };

  const handleConfirmRevoke = async () => {
    if (!revokeTarget) return;
    setRevoking(true);
    try {
      await keysApi.revoke(revokeTarget.id);
      setKeys((prev) => prev.filter((k) => k.id !== revokeTarget.id));
      setRevokeTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to revoke key.');
    } finally {
      setRevoking(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[240px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('keys.searchPlaceholder')}
              className="w-full rounded-lg border border-zinc-200 bg-white py-1.5 pl-9 pr-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>

          <div className="inline-flex rounded-lg border border-zinc-200 bg-white p-0.5 text-xs">
            {(
              [
                { value: '', label: t('common.all') },
                { value: 'active', label: t('status.active') },
                { value: 'disabled', label: t('status.disabled') },
                { value: 'expired', label: t('status.expired') },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setStatusFilter(opt.value)}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  statusFilter === opt.value
                    ? 'bg-zinc-900 text-white'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => loadKeys(false)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {t('common.refresh')}
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setCreateError(null);
                setCreatePin('');
                setCreateServiceIds([]);
                setCreateOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" />
              {t('keys.createBtn')}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          {error}
        </div>
      )}

      {/* Data Table */}
      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
        {keys.length === 0 && !loading ? (
          <EmptyState
            icon={KeyRound}
            title={t('keys.emptyTitle')}
            description={isAdmin ? t('keys.emptyAdmin') : t('keys.emptyMember')}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-zinc-200 text-left text-xs">
              <thead className="bg-zinc-50/80 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                <tr>
                  <th className="px-4 py-3">{t('keys.col.name')}</th>
                  <th className="px-4 py-3">{t('keys.col.maskedKey')}</th>
                  <th className="px-4 py-3">{t('budget.col.budget')}</th>
                  <th className="px-4 py-3">{t('services.allowedApis')}</th>
                  <th className="px-4 py-3">{t('keys.col.owner')}</th>
                  <th className="px-4 py-3">{t('keys.col.lastUsed')}</th>
                  <th className="px-4 py-3">{t('keys.col.status')}</th>
                  {isManagerOrAdmin && (
                    <th className="px-4 py-3 text-right">{t('keys.col.actions')}</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 bg-white">
                {keys.map((key) => {
                  const pct =
                    key.budget_limit_usd && key.budget_limit_usd > 0
                      ? Math.min(100, (key.spent_usd / key.budget_limit_usd) * 100)
                      : 0;
                  const barColor =
                    pct >= 100 ? 'bg-rose-500' : pct >= 80 ? 'bg-amber-500' : 'bg-emerald-500';
                  return (
                    <tr key={key.id} className="transition hover:bg-zinc-50/70">
                      <td className="px-4 py-3.5">
                        <p className="font-medium text-zinc-900">{key.name}</p>
                        <p className="mt-0.5 text-[11px] text-zinc-400">
                          {formatDate(key.expires_at, locale, t('common.never'))} · {key.rate_limit_rpm} RPM
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <code className="rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 font-mono text-[11px] text-zinc-700">
                          {key.key_prefix}
                        </code>
                      </td>
                      <td className="min-w-[155px] px-4 py-3.5">
                        {key.budget_limit_usd !== null ? (
                          <div>
                            <div className="flex items-baseline justify-between font-mono text-[11px] tabular-nums">
                              <span className="font-semibold text-zinc-900">
                                {formatUsd(key.spent_usd)}
                              </span>
                              <span className="text-zinc-400">
                                / {formatUsd(key.budget_limit_usd)}
                              </span>
                            </div>
                            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-zinc-100">
                              <div
                                className={`h-full rounded-full transition-all ${barColor}`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            {key.is_budget_exceeded && (
                              <p className="mt-1 text-[10px] font-semibold text-rose-600">
                                {t('budget.exceeded')}
                              </p>
                            )}
                          </div>
                        ) : (
                          <div>
                            <p className="font-mono text-[11px] font-medium text-zinc-700">
                              {formatUsd(key.spent_usd)}
                            </p>
                            <p className="text-[10px] text-zinc-400">{t('budget.unlimited')}</p>
                          </div>
                        )}
                      </td>
                      <td className="max-w-[200px] px-4 py-3.5">
                        <ServiceTagList services={key.services} compact />
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-medium text-zinc-800">{key.owner.full_name}</p>
                        <p className="text-[11px] text-zinc-400">
                          {key.manager ? `Mgr: ${key.manager.full_name}` : key.owner.email}
                        </p>
                      </td>
                      <td
                        className="whitespace-nowrap px-4 py-3.5 tabular-nums text-zinc-600"
                        title={formatDateTime(key.last_used_at, locale)}
                      >
                        {formatRelativeTime(key.last_used_at, locale, t)}
                      </td>
                      <td className="px-4 py-3.5">
                        <KeyStatusBadge isActive={key.is_active} isExpired={key.is_expired} />
                      </td>
                      {isManagerOrAdmin && (
                        <td className="px-4 py-3.5">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => handleOpenTopup(key)}
                              title={t('budget.topupBtn')}
                              className="rounded-md p-1.5 text-zinc-500 transition hover:bg-emerald-50 hover:text-emerald-700"
                            >
                              <DollarSign className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenEditScopes(key)}
                              title={t('services.editScopes')}
                              className="rounded-md p-1.5 text-zinc-500 transition hover:bg-indigo-50 hover:text-indigo-700"
                            >
                              <SlidersHorizontal className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={togglingId === key.id}
                              onClick={() => handleToggleActive(key)}
                              title={
                                key.is_active ? t('keys.action.disable') : t('keys.action.enable')
                              }
                              className={`rounded-md p-1.5 transition ${
                                key.is_active
                                  ? 'text-zinc-500 hover:bg-amber-50 hover:text-amber-700'
                                  : 'text-emerald-600 hover:bg-emerald-50 hover:text-emerald-700'
                              }`}
                            >
                              <Power className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenReassign(key)}
                              title={t('keys.action.reassign')}
                              className="rounded-md p-1.5 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900"
                            >
                              <UserCog className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setRevokeTarget(key)}
                              title={t('keys.action.revoke')}
                              className="rounded-md p-1.5 text-zinc-500 transition hover:bg-rose-50 hover:text-rose-600"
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

      {/* Create API Key Modal (Admin) */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={t('keys.createModal.title')}
        description={t('keys.createModal.desc')}
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleCreate} className="max-h-[75vh] space-y-4 overflow-y-auto pr-1">
          {createError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {createError}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700">
              {t('keys.createModal.nameLabel')}
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={createName}
              onChange={(e) => setCreateName(e.target.value)}
              placeholder={t('keys.createModal.namePlaceholder')}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <BudgetPicker
            label={t('budget.label')}
            presets={presets}
            value={createBudgetUsd}
            onChange={setCreateBudgetUsd}
            allowUnlimited
            resetPeriod={createResetPeriod}
            onResetPeriodChange={setCreateResetPeriod}
          />

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700">
              {t('keys.createModal.ownerLabel')}
            </label>
            <select
              required
              value={createOwnerId}
              onChange={(e) => setCreateOwnerId(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-indigo-500 focus:outline-none"
            >
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.full_name} ({u.email}) — {roleText(u.role)}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                {t('keys.createModal.managerLabel')}
              </label>
              <select
                value={createManagerId}
                onChange={(e) => setCreateManagerId(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-indigo-500 focus:outline-none"
              >
                {managers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name} ({roleText(m.role)})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                {t('keys.createModal.expiryLabel')}
              </label>
              <select
                value={createExpiryDays}
                onChange={(e) => setCreateExpiryDays(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-indigo-500 focus:outline-none"
              >
                <option value="30">{t('duration.30')}</option>
                <option value="90">{t('duration.90')}</option>
                <option value="180">{t('duration.180')}</option>
                <option value="365">{t('duration.365')}</option>
                <option value="never">{t('duration.never')}</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                {t('budget.rpmLabel')}
              </label>
              <input
                type="number"
                min={1}
                max={10000}
                value={createRpm}
                onChange={(e) => setCreateRpm(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs text-zinc-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <ServiceScopePicker
            label={t('services.allowedApis')}
            services={services}
            selectedIds={createServiceIds}
            onChange={setCreateServiceIds}
          />

          <ApprovalPinInput
            value={createPin}
            onChange={setCreatePin}
            required={Boolean(policy?.require_approval_pin)}
          />

          <div className="flex justify-end gap-2 border-t border-zinc-200 pt-4">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-zinc-200 px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={creating}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-indigo-700 disabled:opacity-50"
            >
              {creating ? t('keys.createModal.submitting') : t('keys.createModal.submit')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Top Up Budget Modal */}
      <Modal
        open={Boolean(topupTarget)}
        onClose={() => setTopupTarget(null)}
        title={t('budget.topupModal.title')}
        description={
          topupTarget
            ? t('budget.topupModal.desc', {
                name: topupTarget.name,
                current:
                  topupTarget.budget_limit_usd !== null
                    ? `$${topupTarget.budget_limit_usd.toFixed(2)}`
                    : t('budget.unlimited'),
              })
            : ''
        }
      >
        <form onSubmit={handleConfirmTopup} className="space-y-4">
          {topupErr && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {topupErr}
            </div>
          )}

          <BudgetPicker
            label={t('budget.topupModal.addLabel')}
            presets={presets}
            value={topupAddUsd}
            onChange={setTopupAddUsd}
          />

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700">
              {t('budget.topupModal.noteLabel')}
            </label>
            <input
              type="text"
              value={topupNote}
              onChange={(e) => setTopupNote(e.target.value)}
              placeholder={t('budget.topupModal.notePlaceholder')}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <ApprovalPinInput
            value={topupPin}
            onChange={setTopupPin}
            required={Boolean(policy?.require_approval_pin)}
          />

          <div className="flex justify-end gap-2 border-t border-zinc-200 pt-4">
            <button
              type="button"
              onClick={() => setTopupTarget(null)}
              className="rounded-lg border border-zinc-200 px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={savingTopup}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-emerald-700 disabled:opacity-50"
            >
              {savingTopup ? t('budget.topupModal.submitting') : t('budget.topupModal.submit')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Key Scopes Modal */}
      <Modal
        open={Boolean(scopesTarget)}
        onClose={() => setScopesTarget(null)}
        title={t('services.editScopesModal.title')}
        description={
          scopesTarget ? t('services.editScopesModal.desc', { name: scopesTarget.name }) : ''
        }
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSaveScopes} className="space-y-4">
          <ServiceScopePicker
            label={t('services.allowedApis')}
            services={services}
            selectedIds={selectedScopeIds}
            onChange={setSelectedScopeIds}
          />
          <div className="flex justify-end gap-2 border-t border-zinc-200 pt-4">
            <button
              type="button"
              onClick={() => setScopesTarget(null)}
              className="rounded-lg border border-zinc-200 px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={savingScopes}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-indigo-700 disabled:opacity-50"
            >
              {savingScopes
                ? t('services.editScopesModal.submitting')
                : t('services.editScopesModal.submit')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Reassign Manager Modal */}
      <Modal
        open={Boolean(reassignTarget)}
        onClose={() => setReassignTarget(null)}
        title={t('keys.reassignModal.title')}
        description={
          reassignTarget ? t('keys.reassignModal.desc', { name: reassignTarget.name }) : ''
        }
      >
        <form onSubmit={handleSaveManager} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700">
              {t('keys.reassignModal.label')}
            </label>
            <select
              required
              value={selectedManagerId}
              onChange={(e) => setSelectedManagerId(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-indigo-500 focus:outline-none"
            >
              {managers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.full_name} ({m.email}) — {roleText(m.role)}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 border-t border-zinc-200 pt-4">
            <button
              type="button"
              onClick={() => setReassignTarget(null)}
              className="rounded-lg border border-zinc-200 px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={savingManager}
              className="rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
            >
              {savingManager
                ? t('keys.reassignModal.submitting')
                : t('keys.reassignModal.submit')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Permanent Revoke Confirmation Modal */}
      <Modal
        open={Boolean(revokeTarget)}
        onClose={() => setRevokeTarget(null)}
        title={t('keys.revokeModal.title')}
        description={t('keys.revokeModal.desc')}
      >
        {revokeTarget && (
          <div className="space-y-4">
            <p className="text-sm text-zinc-600">
              {t('keys.revokeModal.warning', {
                name: revokeTarget.name,
                prefix: revokeTarget.key_prefix,
              })}
            </p>
            <div className="flex justify-end gap-2 border-t border-zinc-200 pt-4">
              <button
                type="button"
                onClick={() => setRevokeTarget(null)}
                className="rounded-lg border border-zinc-200 px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                disabled={revoking}
                onClick={handleConfirmRevoke}
                className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-rose-700 disabled:opacity-50"
              >
                {revoking ? t('keys.revokeModal.submitting') : t('keys.revokeModal.submit')}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* One-time Secret Key Display */}
      <SecretKeyModal
        open={Boolean(revealedKey)}
        apiKey={revealedKey?.apiKey ?? null}
        rawKey={revealedKey?.rawKey ?? null}
        onClose={() => setRevealedKey(null)}
      />
    </div>
  );
};
