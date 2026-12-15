import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Inbox,
  Plus,
  RefreshCw,
  Send,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { requestsApi, securityApi, servicesApi, usersApi } from '../lib/api';
import { formatDateTime } from '../lib/format';
import type {
  ApiKey,
  ApiKeyRequest,
  ApiService,
  BudgetResetPeriod,
  SecurityPolicy,
  User,
  UserRole,
} from '../types/api';
import { RequestStatusBadge } from '../components/Badge';
import { ApprovalPinInput, BudgetPicker } from '../components/BudgetPicker';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';
import { SecretKeyModal } from '../components/SecretKeyModal';
import { ServiceScopePicker, ServiceTagList } from '../components/ServiceScopePicker';

export const RequestsPage: React.FC = () => {
  const { user, isAdmin, isManagerOrAdmin } = useAuth();
  const { t, locale } = useI18n();
  const [requests, setRequests] = useState<ApiKeyRequest[]>([]);
  const [managers, setManagers] = useState<User[]>([]);
  const [services, setServices] = useState<ApiService[]>([]);
  const [policy, setPolicy] = useState<SecurityPolicy | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [tab, setTab] = useState<'pending' | 'all' | 'mine'>(
    isManagerOrAdmin ? 'pending' : 'mine'
  );

  // Submission form
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [projectName, setProjectName] = useState('');
  const [purpose, setPurpose] = useState('');
  const [expiryDays, setExpiryDays] = useState('90');
  const [reqBudgetUsd, setReqBudgetUsd] = useState<number | null>(10);
  const [reqResetPeriod, setReqResetPeriod] = useState<BudgetResetPeriod>('none');
  const [requestServiceIds, setRequestServiceIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);

  // Approve Modal
  const [approveTarget, setApproveTarget] = useState<ApiKeyRequest | null>(null);
  const [approveKeyName, setApproveKeyName] = useState('');
  const [approveExpiry, setApproveExpiry] = useState('90');
  const [approveManagerId, setApproveManagerId] = useState('');
  const [approveBudgetUsd, setApproveBudgetUsd] = useState<number | null>(10);
  const [approveResetPeriod, setApproveResetPeriod] = useState<BudgetResetPeriod>('none');
  const [approveRpm, setApproveRpm] = useState('60');
  const [approveNote, setApproveNote] = useState('');
  const [approveServiceIds, setApproveServiceIds] = useState<string[]>([]);
  const [approvePin, setApprovePin] = useState('');
  const [approveErr, setApproveErr] = useState<string | null>(null);
  const [approving, setApproving] = useState(false);

  // Reject Modal
  const [rejectTarget, setRejectTarget] = useState<ApiKeyRequest | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [rejecting, setRejecting] = useState(false);

  // One-time Secret Key Reveal Modal
  const [revealedKey, setRevealedKey] = useState<{ apiKey: ApiKey; rawKey: string } | null>(null);

  const presets = policy?.budget_presets ?? [1, 5, 10, 20, 50, 100];

  const roleText = (r: UserRole) =>
    r === 'admin' ? t('role.admin') : r === 'manager' ? t('role.manager') : t('role.member');

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const filters = isManagerOrAdmin
        ? tab === 'pending'
          ? { status: 'pending' as const }
          : tab === 'mine'
            ? { mine_only: true }
            : {}
        : { mine_only: true };
      const data = await requestsApi.list(filters);
      setRequests(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load key requests.');
    } finally {
      setLoading(false);
    }
  }, [isManagerOrAdmin, tab]);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  useEffect(() => {
    servicesApi.list(false).then(setServices).catch(() => {});
    securityApi
      .getPolicy()
      .then((pol) => {
        setPolicy(pol);
        setApproveRpm(String(pol.default_rate_limit_rpm || 60));
      })
      .catch(() => {});

    if (!isManagerOrAdmin) return;
    usersApi
      .list()
      .then((list) => {
        setManagers(
          list.filter((u) => u.is_active && (u.role === 'admin' || u.role === 'manager'))
        );
      })
      .catch(() => {});
  }, [isManagerOrAdmin]);

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSubmitSuccess(null);
    try {
      await requestsApi.create({
        project_name: projectName.trim(),
        purpose: purpose.trim(),
        requested_expiry_days: expiryDays === 'never' ? null : Number(expiryDays),
        requested_budget_usd: reqBudgetUsd,
        budget_reset_period: reqResetPeriod,
        provisioning_mode: 'gateway',
        service_ids: requestServiceIds,
      });
      setProjectName('');
      setPurpose('');
      setExpiryDays('90');
      setReqBudgetUsd(10);
      setRequestServiceIds([]);
      setFormModalOpen(false);
      setSubmitSuccess(t('requests.submittedSuccess'));
      await loadRequests();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit request.');
    } finally {
      setSubmitting(false);
    }
  };

  const openApproveModal = (req: ApiKeyRequest) => {
    setApproveTarget(req);
    setApproveKeyName(req.project_name);
    setApproveExpiry(req.requested_expiry_days ? String(req.requested_expiry_days) : 'never');
    setApproveManagerId(user?.id || managers[0]?.id || '');
    setApproveBudgetUsd(req.requested_budget_usd ?? 10);
    setApproveResetPeriod(req.budget_reset_period || 'none');
    setApproveRpm(String(policy?.default_rate_limit_rpm || 60));
    setApproveNote('');
    setApprovePin('');
    setApproveErr(null);
    setApproveServiceIds((req.services ?? []).map((s) => s.id));
  };

  const handleApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approveTarget) return;
    setApproving(true);
    setApproveErr(null);
    try {
      const noExpiry = approveExpiry === 'never';
      const res = await requestsApi.approve(approveTarget.id, {
        key_name: approveKeyName.trim(),
        expiry_days: noExpiry ? null : Number(approveExpiry),
        no_expiry: noExpiry,
        managed_by: approveManagerId || undefined,
        review_note: approveNote.trim() || undefined,
        service_ids: approveServiceIds,
        provisioning_mode: 'gateway',
        budget_limit_usd: approveBudgetUsd,
        no_budget_limit: approveBudgetUsd === null,
        budget_reset_period: approveResetPeriod,
        rate_limit_rpm: Number(approveRpm) || 60,
        approval_pin: approvePin || undefined,
      });
      setApproveTarget(null);
      setApprovePin('');
      setRevealedKey({ apiKey: res.api_key, rawKey: res.raw_key });
      await loadRequests();
    } catch (err) {
      setApproveErr(err instanceof Error ? err.message : 'Failed to approve request.');
    } finally {
      setApproving(false);
    }
  };

  const handleReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    setRejecting(true);
    setError(null);
    try {
      await requestsApi.reject(rejectTarget.id, rejectNote.trim());
      setRejectTarget(null);
      setRejectNote('');
      await loadRequests();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reject request.');
    } finally {
      setRejecting(false);
    }
  };

  const requestFormFields = (
    <form onSubmit={handleSubmitRequest} className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium text-zinc-700">
            {t('requests.form.projectLabel')}
          </label>
          <input
            type="text"
            required
            minLength={2}
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            placeholder={t('requests.form.projectPlaceholder')}
            className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-zinc-700">
            {t('requests.form.durationLabel')}
          </label>
          <select
            value={expiryDays}
            onChange={(e) => setExpiryDays(e.target.value)}
            className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          >
            <option value="30">{t('duration.30')}</option>
            <option value="60">{t('duration.60')}</option>
            <option value="90">{t('duration.90')}</option>
            <option value="180">{t('duration.180')}</option>
            <option value="365">{t('duration.365')}</option>
            <option value="never">{t('duration.noExpiry')}</option>
          </select>
        </div>
      </div>

      <BudgetPicker
        label={t('budget.requestedLabel')}
        presets={presets}
        value={reqBudgetUsd}
        onChange={setReqBudgetUsd}
        resetPeriod={reqResetPeriod}
        onResetPeriodChange={setReqResetPeriod}
      />

      <ServiceScopePicker
        label={t('services.requestedApis')}
        services={services}
        selectedIds={requestServiceIds}
        onChange={setRequestServiceIds}
      />

      <div>
        <label className="mb-1 block text-xs font-medium text-zinc-700">
          {t('requests.form.purposeLabel')}
        </label>
        <textarea
          required
          minLength={5}
          rows={3}
          value={purpose}
          onChange={(e) => setPurpose(e.target.value)}
          placeholder={t('requests.form.purposePlaceholder')}
          className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
        />
      </div>

      <div className="flex justify-end gap-2">
        {formModalOpen && (
          <button
            type="button"
            onClick={() => setFormModalOpen(false)}
            className="rounded-lg border border-zinc-200 px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
          >
            {t('common.cancel')}
          </button>
        )}
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-indigo-700 disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
          {submitting ? t('requests.form.submitting') : t('requests.form.submit')}
        </button>
      </div>
    </form>
  );

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          {error}
        </div>
      )}

      {submitSuccess && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
          {submitSuccess}
        </div>
      )}

      {/* Member Inline Request Form */}
      {!isManagerOrAdmin && (
        <div className="rounded-xl border border-zinc-200 bg-white p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-zinc-900">
              {t('requests.memberFormTitle')}
            </h2>
            <p className="text-xs text-zinc-500">{t('requests.memberFormDesc')}</p>
          </div>
          {requestFormFields}
        </div>
      )}

      {/* Admin / Manager Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {isManagerOrAdmin ? (
          <div className="inline-flex rounded-lg border border-zinc-200 bg-white p-0.5 text-xs">
            {(
              [
                { id: 'pending', label: t('requests.tab.pending') },
                { id: 'all', label: t('requests.tab.all') },
                { id: 'mine', label: t('requests.tab.mine') },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`rounded-md px-3 py-1.5 font-medium transition ${
                  tab === item.id
                    ? 'bg-zinc-900 text-white'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        ) : (
          <h2 className="text-sm font-semibold text-zinc-900">{t('requests.mySubmitted')}</h2>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadRequests}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {t('common.refresh')}
          </button>
          {isManagerOrAdmin && (
            <button
              type="button"
              onClick={() => {
                setRequestServiceIds([]);
                setFormModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" />
              {t('requests.newBtn')}
            </button>
          )}
        </div>
      </div>

      {/* Requests List Table */}
      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
        {requests.length === 0 && !loading ? (
          <EmptyState
            icon={Inbox}
            title={
              tab === 'pending' ? t('requests.emptyPendingTitle') : t('requests.emptyAllTitle')
            }
            description={
              tab === 'pending' ? t('requests.emptyPendingDesc') : t('requests.emptyAllDesc')
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-zinc-200 text-left text-xs">
              <thead className="bg-zinc-50/80 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                <tr>
                  <th className="px-4 py-3">{t('requests.col.project')}</th>
                  <th className="px-4 py-3">{t('budget.requestedLabel')}</th>
                  <th className="px-4 py-3">{t('services.requestedApis')}</th>
                  {isManagerOrAdmin && <th className="px-4 py-3">{t('requests.col.requester')}</th>}
                  <th className="px-4 py-3">{t('requests.col.status')}</th>
                  <th className="px-4 py-3">{t('requests.col.review')}</th>
                  <th className="px-4 py-3">{t('requests.col.submitted')}</th>
                  {isManagerOrAdmin && (
                    <th className="px-4 py-3 text-right">{t('requests.col.actions')}</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 bg-white">
                {requests.map((req) => (
                  <tr key={req.id} className="align-top transition hover:bg-zinc-50/70">
                    <td className="max-w-xs px-4 py-3.5">
                      <p className="font-medium text-zinc-900">{req.project_name}</p>
                      <p className="mt-1 whitespace-pre-wrap text-zinc-500">{req.purpose}</p>
                      <p className="mt-1 text-[11px] text-zinc-400">
                        {req.requested_expiry_days
                          ? t('duration.daysCount', { days: req.requested_expiry_days })
                          : t('duration.noExpiry')}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <p className="font-mono font-semibold text-zinc-900">
                        {req.requested_budget_usd !== null
                          ? `$${req.requested_budget_usd.toFixed(2)}`
                          : t('budget.unlimited')}
                      </p>
                      <span className="mt-1 inline-block rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600">
                        AI Gateway
                      </span>
                    </td>
                    <td className="max-w-[200px] px-4 py-3.5">
                      <ServiceTagList services={req.services} compact />
                    </td>
                    {isManagerOrAdmin && (
                      <td className="px-4 py-3.5">
                        <p className="font-medium text-zinc-800">{req.requester.full_name}</p>
                        <p className="text-[11px] text-zinc-400">{req.requester.email}</p>
                      </td>
                    )}
                    <td className="px-4 py-3.5">
                      <RequestStatusBadge status={req.status} />
                    </td>
                    <td className="max-w-xs px-4 py-3.5 text-zinc-600">
                      {req.reviewer ? (
                        <div>
                          <p className="font-medium text-zinc-800">{req.reviewer.full_name}</p>
                          {req.review_note && (
                            <p className="mt-0.5 text-[11px] text-zinc-500">{req.review_note}</p>
                          )}
                        </div>
                      ) : (
                        <span className="text-zinc-400">{t('requests.awaitingReview')}</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 tabular-nums text-zinc-500">
                      {formatDateTime(req.created_at, locale)}
                    </td>
                    {isManagerOrAdmin && (
                      <td className="px-4 py-3.5">
                        {req.status === 'pending' ? (
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openApproveModal(req)}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white transition hover:bg-emerald-700"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {t('requests.btnApprove')}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRejectTarget(req);
                                setRejectNote('');
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              {t('requests.btnReject')}
                            </button>
                          </div>
                        ) : (
                          <span className="block text-right text-[11px] text-zinc-400">
                            {t('requests.reviewed')}
                          </span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* New Request Modal */}
      <Modal
        open={formModalOpen}
        onClose={() => setFormModalOpen(false)}
        title={t('requests.newModal.title')}
        description={t('requests.newModal.desc')}
        maxWidthClass="max-w-xl"
      >
        <div className="max-h-[75vh] overflow-y-auto pr-1">{requestFormFields}</div>
      </Modal>

      {/* Approve Request Modal (with Budget Presets + Mode + Approval PIN) */}
      <Modal
        open={Boolean(approveTarget)}
        onClose={() => setApproveTarget(null)}
        title={t('requests.approveModal.title')}
        description={
          approveTarget
            ? t('requests.approveModal.desc', {
                name: approveTarget.requester.full_name,
                email: approveTarget.requester.email,
              })
            : ''
        }
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleApprove} className="max-h-[75vh] space-y-4 overflow-y-auto pr-1">
          {approveErr && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {approveErr}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700">
              {t('requests.approveModal.keyName')}
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={approveKeyName}
              onChange={(e) => setApproveKeyName(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>

          <BudgetPicker
            label={t('budget.label')}
            presets={presets}
            value={approveBudgetUsd}
            onChange={setApproveBudgetUsd}
            allowUnlimited={isAdmin}
            resetPeriod={approveResetPeriod}
            onResetPeriodChange={setApproveResetPeriod}
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                {t('keys.createModal.expiryLabel')}
              </label>
              <select
                value={approveExpiry}
                onChange={(e) => setApproveExpiry(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-indigo-500 focus:outline-none"
              >
                <option value="30">{t('duration.30')}</option>
                <option value="60">{t('duration.60')}</option>
                <option value="90">{t('duration.90')}</option>
                <option value="180">{t('duration.180')}</option>
                <option value="365">{t('duration.365')}</option>
                <option value="never">{t('duration.never')}</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                {t('keys.createModal.managerLabel')}
              </label>
              <select
                value={approveManagerId}
                onChange={(e) => setApproveManagerId(e.target.value)}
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
                {t('budget.rpmLabel')}
              </label>
              <input
                type="number"
                min={1}
                max={10000}
                value={approveRpm}
                onChange={(e) => setApproveRpm(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs text-zinc-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <ServiceScopePicker
            label={t('services.allowedApis')}
            services={services}
            selectedIds={approveServiceIds}
            onChange={setApproveServiceIds}
          />

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700">
              {t('requests.approveModal.noteLabel')}
            </label>
            <input
              type="text"
              value={approveNote}
              onChange={(e) => setApproveNote(e.target.value)}
              placeholder={t('requests.approveModal.notePlaceholder')}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <ApprovalPinInput
            value={approvePin}
            onChange={setApprovePin}
            required={Boolean(policy?.require_approval_pin)}
          />

          <div className="flex justify-end gap-2 border-t border-zinc-200 pt-4">
            <button
              type="button"
              onClick={() => setApproveTarget(null)}
              className="rounded-lg border border-zinc-200 px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={approving}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-emerald-700 disabled:opacity-50"
            >
              {approving
                ? t('requests.approveModal.submitting')
                : t('requests.approveModal.submit')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Reject Request Modal */}
      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title={t('requests.rejectModal.title')}
        description={
          rejectTarget ? t('requests.rejectModal.desc', { name: rejectTarget.project_name }) : ''
        }
      >
        <form onSubmit={handleReject} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700">
              {t('requests.rejectModal.reasonLabel')}
            </label>
            <textarea
              required
              minLength={3}
              rows={3}
              value={rejectNote}
              onChange={(e) => setRejectNote(e.target.value)}
              placeholder={t('requests.rejectModal.reasonPlaceholder')}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-rose-500 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2 border-t border-zinc-200 pt-4">
            <button
              type="button"
              onClick={() => setRejectTarget(null)}
              className="rounded-lg border border-zinc-200 px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={rejecting}
              className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-rose-700 disabled:opacity-50"
            >
              {rejecting
                ? t('requests.rejectModal.submitting')
                : t('requests.rejectModal.submit')}
            </button>
          </div>
        </form>
      </Modal>

      {/* One-time Secret Key Reveal */}
      <SecretKeyModal
        open={Boolean(revealedKey)}
        apiKey={revealedKey?.apiKey ?? null}
        rawKey={revealedKey?.rawKey ?? null}
        onClose={() => setRevealedKey(null)}
      />
    </div>
  );
};
