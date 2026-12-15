import React, { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, DollarSign, Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import type { BudgetResetPeriod, ProvisioningMode } from '../types/api';

interface BudgetPickerProps {
  label: string;
  presets: number[];
  value: number | null;
  onChange: (val: number | null) => void;
  allowUnlimited?: boolean;
  resetPeriod?: BudgetResetPeriod;
  onResetPeriodChange?: (period: BudgetResetPeriod) => void;
}

export const BudgetPicker: React.FC<BudgetPickerProps> = ({
  label,
  presets,
  value,
  onChange,
  allowUnlimited = false,
  resetPeriod,
  onResetPeriodChange,
}) => {
  const { t } = useI18n();
  const isCustom = value !== null && !presets.includes(value);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <label className="flex items-center gap-1.5 text-xs font-medium text-zinc-700">
          <DollarSign className="h-3.5 w-3.5 text-zinc-500" />
          {label}
        </label>
        {onResetPeriodChange && resetPeriod !== undefined && (
          <select
            value={resetPeriod}
            onChange={(e) => onResetPeriodChange(e.target.value as BudgetResetPeriod)}
            className="rounded-md border border-zinc-200 bg-white px-2 py-0.5 text-[11px] text-zinc-700 focus:border-indigo-500 focus:outline-none"
          >
            <option value="none">{t('budget.reset.none')}</option>
            <option value="monthly">{t('budget.reset.monthly')}</option>
            <option value="weekly">{t('budget.reset.weekly')}</option>
            <option value="daily">{t('budget.reset.daily')}</option>
          </select>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {presets.map((amt) => {
          const active = value === amt;
          return (
            <button
              key={amt}
              type="button"
              onClick={() => onChange(amt)}
              className={`rounded-lg border px-3 py-1.5 font-mono text-xs font-medium tabular-nums transition ${
                active
                  ? 'border-indigo-600 bg-indigo-600 text-white'
                  : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50'
              }`}
            >
              ${amt}
            </button>
          );
        })}

        {allowUnlimited && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              value === null
                ? 'border-zinc-900 bg-zinc-900 text-white'
                : 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 hover:bg-zinc-50'
            }`}
          >
            {t('budget.unlimited')}
          </button>
        )}
      </div>

      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-xs text-zinc-400">
            $
          </span>
          <input
            type="number"
            min={0.5}
            max={100000}
            step="0.5"
            value={value === null ? '' : value}
            onChange={(e) => {
              const raw = e.target.value;
              if (raw === '') {
                onChange(allowUnlimited ? null : 5);
              } else {
                const parsed = Number(raw);
                if (!Number.isNaN(parsed) && parsed >= 0) {
                  onChange(parsed);
                }
              }
            }}
            placeholder={t('budget.customPlaceholder')}
            className={`w-full rounded-lg border py-1.5 pl-7 pr-12 font-mono text-xs tabular-nums text-zinc-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 ${
              isCustom ? 'border-indigo-400 bg-indigo-50/30' : 'border-zinc-300 bg-white'
            }`}
          />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-medium text-zinc-400">
            USD
          </span>
        </div>
      </div>
    </div>
  );
};

interface ModeSelectorProps {
  value: ProvisioningMode;
  onChange: (mode: ProvisioningMode) => void;
  hasOpenRouter: boolean;
}

export const ProvisioningModeSelector: React.FC<ModeSelectorProps> = ({
  value,
  onChange,
  hasOpenRouter,
}) => {
  const { t } = useI18n();
  return (
    <div>
      <label className="mb-1.5 block text-xs font-medium text-zinc-700">
        {t('budget.modeLabel')}
      </label>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => onChange('gateway')}
          className={`rounded-lg border p-3 text-left transition ${
            value === 'gateway'
              ? 'border-indigo-600 bg-indigo-50/40 ring-1 ring-indigo-600'
              : 'border-zinc-200 bg-white hover:border-zinc-300'
          }`}
        >
          <p className="text-xs font-semibold text-zinc-900">{t('budget.mode.gatewayTitle')}</p>
          <p className="mt-0.5 text-[11px] text-zinc-500">{t('budget.mode.gatewayDesc')}</p>
        </button>

        <button
          type="button"
          onClick={() => onChange('openrouter')}
          className={`rounded-lg border p-3 text-left transition ${
            value === 'openrouter'
              ? 'border-indigo-600 bg-indigo-50/40 ring-1 ring-indigo-600'
              : 'border-zinc-200 bg-white hover:border-zinc-300'
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <p className="text-xs font-semibold text-zinc-900">
              {t('budget.mode.openrouterTitle')}
            </p>
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                hasOpenRouter
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-amber-50 text-amber-700'
              }`}
            >
              {hasOpenRouter ? t('status.active') : t('security.notConfiguredShort')}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-zinc-500">{t('budget.mode.openrouterDesc')}</p>
        </button>
      </div>
    </div>
  );
};

interface SecureSecretInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange' | 'defaultValue'> {
  value: string;
  onChange: (val: string) => void;
}

/**
 * Uncontrolled password input that avoids reflecting typed secrets into the HTML DOM `value` attribute.
 * Clears its DOM field automatically whenever parent resets `value` to an empty string.
 */
export const SecureSecretInput: React.FC<SecureSecretInputProps> = ({
  value,
  onChange,
  autoComplete = 'off',
  ...rest
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (value === '' && inputRef.current && inputRef.current.value !== '') {
      inputRef.current.value = '';
    }
  }, [value]);

  return (
    <input
      ref={inputRef}
      type="password"
      defaultValue=""
      autoComplete={autoComplete}
      onChange={(e) => onChange(e.target.value)}
      {...rest}
    />
  );
};

interface ApprovalPinInputProps {
  value: string;
  onChange: (val: string) => void;
  required: boolean;
}

export const ApprovalPinInput: React.FC<ApprovalPinInputProps> = ({
  value,
  onChange,
  required,
}) => {
  const { user } = useAuth();
  const { t } = useI18n();

  if (!required) return null;

  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3.5">
      <div className="mb-2 flex items-center justify-between gap-2">
        <label className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
          <Lock className="h-3.5 w-3.5 text-amber-700" />
          {t('security.pin.inputLabel')}
        </label>
        {!user?.has_approval_pin && (
          <Link
            to="/security"
            className="text-[11px] font-semibold text-indigo-600 underline hover:text-indigo-700"
          >
            {t('security.pin.setupLink')}
          </Link>
        )}
      </div>

      {!user?.has_approval_pin ? (
        <div className="flex items-start gap-2 text-xs text-amber-800">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
          <span>{t('security.pin.notSetWarning')}</span>
        </div>
      ) : (
        <SecureSecretInput
          required
          minLength={6}
          autoComplete="off"
          value={value}
          onChange={onChange}
          placeholder={t('security.pin.inputPlaceholder')}
          className="w-full rounded-lg border border-amber-300 bg-white px-3 py-2 font-mono text-sm tracking-widest text-zinc-900 placeholder:tracking-normal placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
        />
      )}
    </div>
  );
};
