import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { securityApi } from '../lib/api';
import { formatDateTime } from '../lib/format';
import type {
  AuditChainVerify,
  SecurityAuditLog,
  SecurityPolicy,
} from '../types/api';
import { ApprovalPinInput, SecureSecretInput } from '../components/BudgetPicker';

export const SecurityPage: React.FC = () => {
  const { user, isAdmin, refreshUser } = useAuth();
  const { t, locale } = useI18n();

  const [policy, setPolicy] = useState<SecurityPolicy | null>(null);
  const [auditLogs, setAuditLogs] = useState<SecurityAuditLog[]>([]);
  const [auditTotal, setAuditTotal] = useState(0);
  const [severityFilter, setSeverityFilter] = useState<'' | 'info' | 'warning' | 'critical'>('');
  const [chainVerify, setChainVerify] = useState<AuditChainVerify | null>(null);

  // PIN Setup Form
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [savingPin, setSavingPin] = useState(false);
  const [pinMsg, setPinMsg] = useState<string | null>(null);
  const [pinErr, setPinErr] = useState<string | null>(null);

  // Policy & Budget Guardrails Form (Admin)
  const [requirePin, setRequirePin] = useState(true);
  const [blockPrivate, setBlockPrivate] = useState(false);
  const [monthlyCap, setMonthlyCap] = useState('500');
  const [managerMax, setManagerMax] = useState('50');
  const [defaultRpm, setDefaultRpm] = useState('60');
  const [presetsText, setPresetsText] = useState('1, 5, 10, 20, 50, 100');
  const [policyPin, setPolicyPin] = useState('');
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [policyMsg, setPolicyMsg] = useState<string | null>(null);
  const [policyErr, setPolicyErr] = useState<string | null>(null);

  const [verifyingChain, setVerifyingChain] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [pol, logs] = await Promise.all([
        securityApi.getPolicy(),
        securityApi.listAuditLogs({ severity: severityFilter, limit: 35 }),
      ]);
      setPolicy(pol);
      setRequirePin(pol.require_approval_pin);
      setBlockPrivate(pol.block_private_upstreams);
      setMonthlyCap(
        pol.lab_monthly_budget_cap_usd !== null ? String(pol.lab_monthly_budget_cap_usd) : ''
      );
      setManagerMax(String(pol.max_manager_approval_usd));
      setDefaultRpm(String(pol.default_rate_limit_rpm));
      setPresetsText(pol.budget_presets.join(', '));
      setAuditLogs(logs.items);
      setAuditTotal(logs.total);
    } catch {
      // Handled per section
    }
  }, [severityFilter]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinErr(null);
    setPinMsg(null);
    if (newPin !== confirmPin) {
      setPinErr(t('security.pin.mismatch'));
      return;
    }
    setSavingPin(true);
    try {
      await securityApi.setPin({
        current_pin: user?.has_approval_pin ? currentPin : undefined,
        new_pin: newPin,
      });
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setPinMsg(t('security.pin.savedMsg'));
      await refreshUser();
      await loadAll();
    } catch (err) {
      setPinErr(err instanceof Error ? err.message : 'Failed to update Approval PIN.');
    } finally {
      setSavingPin(false);
    }
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setPolicyErr(null);
    setPolicyMsg(null);
    setSavingPolicy(true);
    try {
      const parsedPresets = presetsText
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => !Number.isNaN(n) && n >= 0.5);

      await securityApi.updatePolicy({
        require_approval_pin: requirePin,
        block_private_upstreams: blockPrivate,
        lab_monthly_budget_cap_usd: monthlyCap.trim() ? Number(monthlyCap) : null,
        clear_monthly_cap: !monthlyCap.trim(),
        max_manager_approval_usd: Number(managerMax) || 50,
        default_rate_limit_rpm: Number(defaultRpm) || 60,
        budget_presets: parsedPresets.length > 0 ? parsedPresets : undefined,
        approval_pin: policyPin || undefined,
      });
      setPolicyPin('');
      setPolicyMsg(t('security.policy.savedMsg'));
      await loadAll();
    } catch (err) {
      setPolicyErr(err instanceof Error ? err.message : 'Failed to save security policy.');
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleVerifyChain = async () => {
    setVerifyingChain(true);
    try {
      const res = await securityApi.verifyAuditChain();
      setChainVerify(res);
    } finally {
      setVerifyingChain(false);
    }
  };

  const severityBadge = (sev: string) => {
    if (sev === 'critical')
      return 'bg-rose-50 text-rose-700 ring-rose-600/20';
    if (sev === 'warning')
      return 'bg-amber-50 text-amber-700 ring-amber-600/20';
    return 'bg-zinc-100 text-zinc-700 ring-zinc-500/20';
  };

  return (
    <div className="space-y-6">
      {/* Top 2-column grid: Approval PIN + OpenRouter Status */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Personal Approval PIN Card */}
        <div className="rounded-xl border border-zinc-200 bg-white p-5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-white">
                <Lock className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-zinc-900">
                  {t('security.pin.cardTitle')}
                </h2>
                <p className="text-xs text-zinc-500">{t('security.pin.cardDesc')}</p>
              </div>
            </div>
            <span
              className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${
                user?.has_approval_pin
                  ? 'bg-emerald-50 text-emerald-700 ring-emerald-600/20'
                  : 'bg-amber-50 text-amber-700 ring-amber-600/20'
              }`}
            >
              {user?.has_approval_pin
                ? t('security.pin.statusSet')
                : t('security.pin.statusUnset')}
            </span>
          </div>

          <form onSubmit={handleSavePin} className="mt-4 space-y-3">
            {pinErr && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {pinErr}
              </div>
            )}
            {pinMsg && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
                {pinMsg}
              </div>
            )}

            {user?.has_approval_pin && (
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  {t('security.pin.currentLabel')}
                </label>
                <SecureSecretInput
                  required
                  value={currentPin}
                  onChange={setCurrentPin}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs text-zinc-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  {t('security.pin.newLabel')}
                </label>
                <SecureSecretInput
                  required
                  minLength={6}
                  value={newPin}
                  onChange={setNewPin}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs text-zinc-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  {t('security.pin.confirmLabel')}
                </label>
                <SecureSecretInput
                  required
                  minLength={6}
                  value={confirmPin}
                  onChange={setConfirmPin}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs text-zinc-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={savingPin}
                className="rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-zinc-800 disabled:opacity-50"
              >
                {t('security.pin.saveBtn')}
              </button>
            </div>
          </form>
        </div>

        {/* Lab Monthly Spend & Self-Hosted Privacy Card */}
        <div className="flex flex-col justify-between rounded-xl border border-zinc-200 bg-white p-5">
          <div>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                  <Wallet className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-zinc-900">
                    {t('security.openrouter.cardTitle')}
                  </h2>
                  <p className="text-xs text-zinc-500">{t('security.openrouter.cardDesc')}</p>
                </div>
              </div>
              <span className="shrink-0 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                {t('status.active')}
              </span>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-3.5">
                <p className="text-[11px] font-medium text-zinc-500">
                  {t('dashboard.kpi.monthlySpend')}
                </p>
                <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-zinc-900">
                  ${(policy?.monthly_spend_usd ?? 0).toFixed(2)}
                </p>
                <p className="mt-0.5 text-[11px] text-zinc-500">
                  {policy?.lab_monthly_budget_cap_usd
                    ? t('dashboard.kpi.ofMonthlyCap', {
                        cap: policy.lab_monthly_budget_cap_usd.toFixed(0),
                      })
                    : t('budget.unlimited')}
                </p>
              </div>

              <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-3.5">
                <p className="text-[11px] font-medium text-zinc-500">
                  {t('security.openrouter.creditsRemaining')}
                </p>
                <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-zinc-900">
                  ${(policy?.max_manager_approval_usd ?? 50).toFixed(0)}
                </p>
                <p className="mt-0.5 text-[11px] text-zinc-500">
                  {policy?.default_rate_limit_rpm ?? 60} RPM · Fernet AES+HMAC
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Admin Policy & Financial Guardrails Form */}
      {isAdmin && (
        <form
          onSubmit={handleSavePolicy}
          className="rounded-xl border border-zinc-200 bg-white p-5 space-y-4"
        >
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <KeyRound className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-zinc-900">
                {t('security.policy.cardTitle')}
              </h2>
              <p className="text-xs text-zinc-500">{t('security.policy.cardDesc')}</p>
            </div>
          </div>

          {policyErr && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {policyErr}
            </div>
          )}
          {policyMsg && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
              {policyMsg}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                {t('security.policy.monthlyCap')}
              </label>
              <input
                type="number"
                min={1}
                step="1"
                value={monthlyCap}
                onChange={(e) => setMonthlyCap(e.target.value)}
                placeholder="500"
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs text-zinc-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                {t('security.policy.managerMax')}
              </label>
              <input
                type="number"
                min={1}
                step="1"
                required
                value={managerMax}
                onChange={(e) => setManagerMax(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs text-zinc-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                {t('security.policy.defaultRpm')}
              </label>
              <input
                type="number"
                min={1}
                max={10000}
                required
                value={defaultRpm}
                onChange={(e) => setDefaultRpm(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs text-zinc-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700">
              {t('security.policy.presetsLabel')}
            </label>
            <input
              type="text"
              value={presetsText}
              onChange={(e) => setPresetsText(e.target.value)}
              placeholder="1, 5, 10, 20, 50, 100"
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs text-zinc-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="space-y-2 pt-1">
            <label className="flex cursor-pointer items-center gap-2.5 text-xs text-zinc-700">
              <input
                type="checkbox"
                checked={requirePin}
                onChange={(e) => setRequirePin(e.target.checked)}
                className="h-4 w-4 rounded border-zinc-300 text-indigo-600"
              />
              {t('security.policy.requirePin')}
            </label>
            <label className="flex cursor-pointer items-center gap-2.5 text-xs text-zinc-700">
              <input
                type="checkbox"
                checked={blockPrivate}
                onChange={(e) => setBlockPrivate(e.target.checked)}
                className="h-4 w-4 rounded border-zinc-300 text-indigo-600"
              />
              {t('security.policy.blockPrivate')}
            </label>
          </div>

          <ApprovalPinInput
            value={policyPin}
            onChange={setPolicyPin}
            required={Boolean(policy?.require_approval_pin || user?.has_approval_pin)}
          />

          <div className="flex justify-end border-t border-zinc-200 pt-4">
            <button
              type="submit"
              disabled={savingPolicy}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-indigo-700 disabled:opacity-50"
            >
              {t('security.policy.saveBtn')}
            </button>
          </div>
        </form>
      )}

      {/* Tamper-Evident Security Audit Log */}
      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-zinc-600" />
            <div>
              <h2 className="text-sm font-semibold text-zinc-900">
                {t('security.audit.cardTitle')}
              </h2>
              <p className="text-xs text-zinc-500">{t('security.audit.cardDesc')}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={severityFilter}
              onChange={(e) =>
                setSeverityFilter(e.target.value as '' | 'info' | 'warning' | 'critical')
              }
              className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-700"
            >
              <option value="">{t('common.all')}</option>
              <option value="info">Info</option>
              <option value="warning">Warning</option>
              <option value="critical">Critical</option>
            </select>

            <button
              type="button"
              disabled={verifyingChain}
              onClick={handleVerifyChain}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              {t('security.audit.verifyBtn')}
            </button>
          </div>
        </div>

        {chainVerify && (
          <div
            className={`flex items-center gap-2 border-b px-5 py-2.5 text-xs font-medium ${
              chainVerify.intact
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            {chainVerify.intact ? (
              <>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                {t('security.audit.verifiedOk', { count: chainVerify.total_records })}
              </>
            ) : (
              <>
                <AlertTriangle className="h-4 w-4 text-rose-600" />
                {t('security.audit.verifiedFail', { id: chainVerify.first_corrupted_id ?? '?' })}
              </>
            )}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-zinc-200 text-left text-xs">
            <thead className="bg-zinc-50/80 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-4 py-3">{t('security.audit.colTime')}</th>
                <th className="px-4 py-3">{t('security.audit.colActor')}</th>
                <th className="px-4 py-3">{t('security.audit.colAction')}</th>
                <th className="px-4 py-3">{t('security.audit.colTarget')}</th>
                <th className="px-4 py-3">{t('security.audit.colHash')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 bg-white">
              {auditLogs.map((log) => (
                <tr key={log.id} className="hover:bg-zinc-50/70">
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums text-zinc-500">
                    {formatDateTime(log.created_at, locale)}
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-zinc-800">{log.actor_email || 'system'}</p>
                    <p className="font-mono text-[10px] text-zinc-400">{log.ip_address || '—'}</p>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex items-center rounded-md px-2 py-0.5 font-mono text-[11px] font-medium ring-1 ring-inset ${severityBadge(
                        log.severity
                      )}`}
                    >
                      {log.action}
                    </span>
                    {log.details && (
                      <p className="mt-1 max-w-xs truncate font-mono text-[10px] text-zinc-400">
                        {JSON.stringify(log.details)}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-zinc-600">
                    {log.target_type ? `${log.target_type}:${log.target_id?.slice(0, 12) ?? ''}` : '—'}
                  </td>
                  <td className="px-4 py-3 font-mono text-[10px] text-zinc-400" title={log.entry_hash}>
                    #{log.id} · {log.entry_hash.slice(0, 14)}…
                  </td>
                </tr>
              ))}
              {auditLogs.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-xs text-zinc-400">
                    {auditTotal === 0 ? 'No security audit events recorded yet.' : ''}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
