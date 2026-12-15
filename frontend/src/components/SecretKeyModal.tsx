import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Check, Copy, FlaskConical, KeyRound } from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import { Modal } from './Modal';
import { ServiceTagList } from './ServiceScopePicker';
import { formatDate } from '../lib/format';
import { API_BASE_URL } from '../lib/api';
import type { ApiKey } from '../types/api';

interface SecretKeyModalProps {
  open: boolean;
  apiKey: ApiKey | null;
  rawKey: string | null;
  onClose: () => void;
}

export const SecretKeyModal: React.FC<SecretKeyModalProps> = ({
  open,
  apiKey,
  rawKey,
  onClose,
}) => {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedCurl, setCopiedCurl] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

  if (!apiKey || !rawKey) return null;

  const gatewayOrigin = API_BASE_URL || window.location.origin;
  const sampleCurl = `curl -H "X-API-Key: ${rawKey}" ${gatewayOrigin}/api/v1/lab/test`;

  const handleCopyKey = async () => {
    try {
      await navigator.clipboard.writeText(rawKey);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 2500);
    } catch {
      // Ignore clipboard restriction
    }
  };

  const handleCopyCurl = async () => {
    try {
      await navigator.clipboard.writeText(sampleCurl);
      setCopiedCurl(true);
      setTimeout(() => setCopiedCurl(false), 2500);
    } catch {
      // Ignore clipboard restriction
    }
  };

  const handleDone = () => {
    setConfirmed(false);
    setCopiedKey(false);
    setCopiedCurl(false);
    onClose();
  };

  const handleTestNow = () => {
    const keyToTest = rawKey;
    handleDone();
    navigate('/logs', { state: { testApiKey: keyToTest } });
  };

  return (
    <Modal
      open={open}
      onClose={handleDone}
      title={t('secret.title')}
      description={t('secret.desc')}
      maxWidthClass="max-w-xl"
      preventBackdropClose
    >
      <div className="space-y-4">
        <div className="flex gap-3 rounded-lg border border-amber-200 bg-amber-50/80 p-3.5 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <p className="font-medium">{t('secret.warningTitle')}</p>
            <p className="mt-0.5 text-xs text-amber-800">{t('secret.warningDesc')}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 rounded-lg border border-zinc-200 bg-zinc-50/70 p-3 text-xs">
          <div>
            <span className="text-zinc-500">{t('secret.keyName')}</span>
            <p className="mt-0.5 font-medium text-zinc-900">{apiKey.name}</p>
          </div>
          <div>
            <span className="text-zinc-500">{t('secret.owner')}</span>
            <p className="mt-0.5 font-medium text-zinc-900">
              {apiKey.owner.full_name} ({apiKey.owner.email})
            </p>
          </div>
          <div>
            <span className="text-zinc-500">{t('secret.managedBy')}</span>
            <p className="mt-0.5 font-medium text-zinc-900">
              {apiKey.manager ? apiKey.manager.full_name : '—'}
            </p>
          </div>
          <div>
            <span className="text-zinc-500">{t('secret.expiration')}</span>
            <p className="mt-0.5 font-medium text-zinc-900">
              {formatDate(apiKey.expires_at, locale, t('common.never'))}
            </p>
          </div>
          <div>
            <span className="text-zinc-500">{t('budget.label')}</span>
            <p className="mt-0.5 font-mono font-semibold text-zinc-900">
              {apiKey.budget_limit_usd !== null
                ? `$${apiKey.budget_limit_usd.toFixed(2)} USD`
                : t('budget.unlimited')}
            </p>
          </div>
          <div>
            <span className="text-zinc-500">{t('budget.modeLabel')}</span>
            <p className="mt-0.5 font-medium text-zinc-900">
              AI Gateway ({apiKey.rate_limit_rpm} RPM)
            </p>
          </div>
          <div className="col-span-2 border-t border-zinc-200 pt-2.5">
            <span className="text-zinc-500">{t('services.allowedApis')}</span>
            <div className="mt-1">
              <ServiceTagList services={apiKey.services} />
            </div>
          </div>
        </div>

        <div>
          <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-zinc-700">
            <KeyRound className="h-3.5 w-3.5 text-zinc-500" />
            {t('secret.secretLabel')}
          </label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={rawKey}
              onFocus={(e) => e.currentTarget.select()}
              className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 font-mono text-xs text-zinc-900 focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleCopyKey}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-indigo-700"
            >
              {copiedKey ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedKey ? t('common.copied') : t('common.copy')}
            </button>
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-700">{t('secret.curlLabel')}</span>
            <button
              type="button"
              onClick={handleCopyCurl}
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              {copiedCurl ? t('secret.copiedCurl') : t('secret.copyCurl')}
            </button>
          </div>
          <pre className="overflow-x-auto rounded-lg border border-zinc-200 bg-zinc-900 px-3 py-2.5 font-mono text-[11px] text-zinc-100">
            {sampleCurl}
          </pre>
        </div>

        <label className="flex cursor-pointer items-center gap-2.5 pt-1 text-xs text-zinc-700">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            className="h-4 w-4 rounded border-zinc-300 text-indigo-600 focus:ring-indigo-500"
          />
          {t('secret.confirmCheck')}
        </label>

        <div className="flex items-center justify-between border-t border-zinc-200 pt-4">
          <button
            type="button"
            onClick={handleTestNow}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50"
          >
            <FlaskConical className="h-3.5 w-3.5 text-indigo-600" />
            {t('secret.testNow')}
          </button>
          <button
            type="button"
            disabled={!confirmed}
            onClick={handleDone}
            className="rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {t('common.done')}
          </button>
        </div>
      </div>
    </Modal>
  );
};
