import React from 'react';
import { Globe, Image, Layers, Mic, Sparkles } from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import type { TranslationKey } from '../i18n/translations';
import type { ApiServiceSummary } from '../types/api';

const categoryStyles: Record<
  string,
  { cls: string; labelKey: TranslationKey; icon: React.ComponentType<{ className?: string }> }
> = {
  llm: {
    cls: 'bg-indigo-50 text-indigo-700 ring-indigo-600/20',
    labelKey: 'services.cat.llm',
    icon: Sparkles,
  },
  image: {
    cls: 'bg-amber-50 text-amber-700 ring-amber-600/20',
    labelKey: 'services.cat.image',
    icon: Image,
  },
  audio: {
    cls: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
    labelKey: 'services.cat.audio',
    icon: Mic,
  },
  aggregator: {
    cls: 'bg-sky-50 text-sky-700 ring-sky-600/20',
    labelKey: 'services.cat.aggregator',
    icon: Layers,
  },
  general: {
    cls: 'bg-zinc-100 text-zinc-700 ring-zinc-500/20',
    labelKey: 'services.cat.general',
    icon: Globe,
  },
};

export const ServiceCategoryBadge: React.FC<{ category: string }> = ({ category }) => {
  const { t } = useI18n();
  const cfg = categoryStyles[category] ?? categoryStyles.general;
  const Icon = cfg.icon;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${cfg.cls}`}
    >
      <Icon className="h-3 w-3" />
      {t(cfg.labelKey)}
    </span>
  );
};

export const ServiceTagList: React.FC<{ services: ApiServiceSummary[]; compact?: boolean }> = ({
  services,
  compact = false,
}) => {
  const { t } = useI18n();
  if (!services || services.length === 0) {
    return (
      <span className="inline-flex items-center rounded-md border border-dashed border-zinc-300 bg-zinc-50 px-2 py-0.5 text-[11px] text-zinc-500">
        {t('services.unrestricted')}
      </span>
    );
  }
  const visible = compact ? services.slice(0, 3) : services;
  const overflow = services.length - visible.length;
  return (
    <div className="flex flex-wrap gap-1">
      {visible.map((svc) => (
        <span
          key={svc.id}
          title={`${svc.name} (${svc.endpoint_prefix})`}
          className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[11px] font-medium text-zinc-700"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
          {svc.name}
        </span>
      ))}
      {overflow > 0 && (
        <span className="inline-flex items-center rounded-md bg-zinc-100 px-1.5 py-0.5 text-[11px] font-medium text-zinc-600">
          +{overflow}
        </span>
      )}
    </div>
  );
};

interface ServiceScopePickerProps {
  label: string;
  services: ApiServiceSummary[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
}

export const ServiceScopePicker: React.FC<ServiceScopePickerProps> = ({
  label,
  services,
  selectedIds,
  onChange,
}) => {
  const { t } = useI18n();
  const activeServices = services.filter((s) => s.is_active);
  const selectedSet = new Set(selectedIds);

  const toggle = (id: string) => {
    if (selectedSet.has(id)) {
      onChange(selectedIds.filter((x) => x !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <label className="text-xs font-medium text-zinc-700">
          {label}
          {selectedIds.length > 0 && (
            <span className="ml-2 rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] font-medium text-indigo-700">
              {t('services.selectedCount', { count: selectedIds.length })}
            </span>
          )}
        </label>
        {activeServices.length > 0 && (
          <div className="flex items-center gap-2 text-[11px]">
            <button
              type="button"
              onClick={() => onChange(activeServices.map((s) => s.id))}
              className="font-medium text-indigo-600 hover:text-indigo-700"
            >
              {t('services.selectAll')}
            </button>
            <span className="text-zinc-300">|</span>
            <button
              type="button"
              onClick={() => onChange([])}
              className="font-medium text-zinc-500 hover:text-zinc-700"
            >
              {t('services.clearAll')}
            </button>
          </div>
        )}
      </div>

      {activeServices.length === 0 ? (
        <div className="rounded-lg border border-dashed border-zinc-200 bg-zinc-50 px-3 py-3 text-xs text-zinc-500">
          {t('services.emptyPicker')}
        </div>
      ) : (
        <div className="max-h-48 divide-y divide-zinc-100 overflow-y-auto rounded-lg border border-zinc-200 bg-white">
          {activeServices.map((svc) => {
            const checked = selectedSet.has(svc.id);
            return (
              <label
                key={svc.id}
                className={`flex cursor-pointer items-center justify-between gap-3 px-3 py-2.5 text-xs transition ${
                  checked ? 'bg-indigo-50/40' : 'hover:bg-zinc-50'
                }`}
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggle(svc.id)}
                    className="mt-0.5 h-4 w-4 rounded border-zinc-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <div className="min-w-0">
                    <p className="truncate font-medium text-zinc-900">{svc.name}</p>
                    <p className="truncate font-mono text-[11px] text-zinc-400">
                      {svc.slug} · {svc.endpoint_prefix}
                    </p>
                  </div>
                </div>
                <div className="shrink-0">
                  <ServiceCategoryBadge category={svc.category} />
                </div>
              </label>
            );
          })}
        </div>
      )}

      <p className="mt-1.5 text-[11px] text-zinc-400">{t('services.unrestrictedHint')}</p>
    </div>
  );
};
