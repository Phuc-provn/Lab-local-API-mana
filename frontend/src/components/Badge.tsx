import React from 'react';
import { useI18n } from '../context/I18nContext';
import type { TranslationKey } from '../i18n/translations';
import type { RequestStatus, UserRole } from '../types/api';

const baseClass =
  'inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset';

export const RoleBadge: React.FC<{ role: UserRole }> = ({ role }) => {
  const { t } = useI18n();
  const styles: Record<UserRole, string> = {
    admin: 'bg-indigo-50 text-indigo-700 ring-indigo-600/20',
    manager: 'bg-sky-50 text-sky-700 ring-sky-600/20',
    member: 'bg-zinc-100 text-zinc-700 ring-zinc-500/20',
  };
  const labels: Record<UserRole, TranslationKey> = {
    admin: 'role.admin',
    manager: 'role.manager',
    member: 'role.member',
  };
  return <span className={`${baseClass} ${styles[role]}`}>{t(labels[role])}</span>;
};

export const KeyStatusBadge: React.FC<{ isActive: boolean; isExpired: boolean }> = ({
  isActive,
  isExpired,
}) => {
  const { t } = useI18n();
  if (isExpired) {
    return (
      <span className={`${baseClass} bg-amber-50 text-amber-700 ring-amber-600/20`}>
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
        {t('status.expired')}
      </span>
    );
  }
  if (!isActive) {
    return (
      <span className={`${baseClass} bg-zinc-100 text-zinc-600 ring-zinc-500/20`}>
        <span className="h-1.5 w-1.5 rounded-full bg-zinc-400" />
        {t('status.disabled')}
      </span>
    );
  }
  return (
    <span className={`${baseClass} bg-emerald-50 text-emerald-700 ring-emerald-600/20`}>
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
      {t('status.active')}
    </span>
  );
};

export const RequestStatusBadge: React.FC<{ status: RequestStatus }> = ({ status }) => {
  const { t } = useI18n();
  const styles: Record<RequestStatus, { cls: string; dot: string; label: TranslationKey }> = {
    pending: {
      cls: 'bg-amber-50 text-amber-700 ring-amber-600/20',
      dot: 'bg-amber-500',
      label: 'status.pending',
    },
    approved: {
      cls: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
      dot: 'bg-emerald-500',
      label: 'status.approved',
    },
    rejected: {
      cls: 'bg-rose-50 text-rose-700 ring-rose-600/20',
      dot: 'bg-rose-500',
      label: 'status.rejected',
    },
  };
  const item = styles[status];
  return (
    <span className={`${baseClass} ${item.cls}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${item.dot}`} />
      {t(item.label)}
    </span>
  );
};

export const MethodBadge: React.FC<{ method: string }> = ({ method }) => {
  const upper = method.toUpperCase();
  const styles: Record<string, string> = {
    GET: 'bg-sky-50 text-sky-700 ring-sky-600/20',
    POST: 'bg-indigo-50 text-indigo-700 ring-indigo-600/20',
    PUT: 'bg-amber-50 text-amber-700 ring-amber-600/20',
    PATCH: 'bg-amber-50 text-amber-700 ring-amber-600/20',
    DELETE: 'bg-rose-50 text-rose-700 ring-rose-600/20',
  };
  return (
    <span
      className={`${baseClass} font-mono text-[11px] ${
        styles[upper] || 'bg-zinc-100 text-zinc-700 ring-zinc-500/20'
      }`}
    >
      {upper}
    </span>
  );
};

export const HttpStatusBadge: React.FC<{ code: number }> = ({ code }) => {
  let cls = 'bg-zinc-100 text-zinc-700 ring-zinc-500/20';
  if (code >= 200 && code < 300) {
    cls = 'bg-emerald-50 text-emerald-700 ring-emerald-600/20';
  } else if (code >= 400 && code < 500) {
    cls = 'bg-amber-50 text-amber-700 ring-amber-600/20';
  } else if (code >= 500) {
    cls = 'bg-rose-50 text-rose-700 ring-rose-600/20';
  }
  return <span className={`${baseClass} font-mono tabular-nums ${cls}`}>{code}</span>;
};
