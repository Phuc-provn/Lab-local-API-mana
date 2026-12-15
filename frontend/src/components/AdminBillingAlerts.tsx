import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, CreditCard, ExternalLink } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { securityApi } from '../lib/api';
import { formatDateTime, formatRelativeTime } from '../lib/format';
import type { BillingAlert } from '../types/api';

export const AdminBillingAlerts: React.FC = () => {
  const { isAdmin } = useAuth();
  const { t, locale } = useI18n();
  const [alerts, setAlerts] = useState<BillingAlert[]>([]);
  const [ackingSlug, setAckingSlug] = useState<string | null>(null);

  const loadAlerts = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const items = await securityApi.listBillingAlerts();
      setAlerts(items);
    } catch {
      // Silently ignore if non-admin or temporarily unavailable
    }
  }, [isAdmin]);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  // Strictly visible to Admin only (hidden from Members and Managers)
  if (!isAdmin || alerts.length === 0) {
    return null;
  }

  const handleAcknowledge = async (slug: string) => {
    setAckingSlug(slug);
    try {
      await securityApi.acknowledgeBillingAlert(slug);
      setAlerts((prev) => prev.filter((a) => a.service_slug !== slug));
    } finally {
      setAckingSlug(null);
    }
  };

  return (
    <div className="rounded-xl border border-rose-200 bg-rose-50/90 p-4 shadow-sm">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-600 text-white">
          <AlertTriangle className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1 space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-rose-950">{t('billing.alert.title')}</h3>
            <p className="mt-0.5 text-xs text-rose-800">{t('billing.alert.subtitle')}</p>
          </div>

          <div className="space-y-2">
            {alerts.map((alert) => (
              <div
                key={alert.service_slug}
                className="flex flex-col gap-3 rounded-lg border border-rose-200 bg-white px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-zinc-900">
                      {alert.service_name}
                    </span>
                    <span className="rounded bg-rose-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-700">
                      HTTP {alert.upstream_status}
                    </span>
                    <span className="text-[11px] font-medium text-rose-700">
                      {t('billing.alert.occurrences', { count: alert.occurrences })}
                    </span>
                    <span
                      className="text-[11px] text-zinc-400"
                      title={formatDateTime(alert.last_seen_at, locale)}
                    >
                      · {formatRelativeTime(alert.last_seen_at, locale, t)}
                    </span>
                  </div>
                  <p className="truncate font-mono text-[11px] text-zinc-600">
                    {alert.error_summary}
                  </p>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {alert.billing_url && (
                    <a
                      href={alert.billing_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-rose-700"
                    >
                      <CreditCard className="h-3.5 w-3.5" />
                      {t('billing.alert.openPortal')}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  <button
                    type="button"
                    disabled={ackingSlug === alert.service_slug}
                    onClick={() => handleAcknowledge(alert.service_slug)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    {t('billing.alert.markResolved')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
