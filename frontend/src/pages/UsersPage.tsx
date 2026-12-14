import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Shield, Users as UsersIcon } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { usersApi } from '../lib/api';
import { formatDate, getInitials } from '../lib/format';
import type { User, UserRole } from '../types/api';
import { RoleBadge } from '../components/Badge';
import { EmptyState } from '../components/EmptyState';

export const UsersPage: React.FC = () => {
  const { user: currentUser, isAdmin } = useAuth();
  const { t, locale } = useI18n();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await usersApi.list();
      setUsers(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load team members.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleUpdate = async (userId: string, body: { role?: UserRole; is_active?: boolean }) => {
    setSavingId(userId);
    setError(null);
    try {
      const updated = await usersApi.update(userId, body);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user.');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-zinc-500">
          <Shield className="h-4 w-4 shrink-0 text-zinc-400" />
          <span>{isAdmin ? t('users.adminHint') : t('users.managerHint')}</span>
        </div>
        <button
          type="button"
          onClick={loadUsers}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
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

      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
        {users.length === 0 && !loading ? (
          <EmptyState
            icon={UsersIcon}
            title={t('users.emptyTitle')}
            description={t('users.emptyDesc')}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-zinc-200 text-left text-xs">
              <thead className="bg-zinc-50/80 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                <tr>
                  <th className="px-4 py-3">{t('users.col.member')}</th>
                  <th className="px-4 py-3">{t('users.col.role')}</th>
                  <th className="px-4 py-3">{t('users.col.ownedKeys')}</th>
                  <th className="px-4 py-3">{t('users.col.status')}</th>
                  <th className="px-4 py-3">{t('users.col.joined')}</th>
                  {isAdmin && <th className="px-4 py-3 text-right">{t('users.col.control')}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 bg-white">
                {users.map((member) => {
                  const isSelf = member.id === currentUser?.id;
                  return (
                    <tr key={member.id} className="transition hover:bg-zinc-50/70">
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2.5">
                          {member.avatar_url ? (
                            <img
                              src={member.avatar_url}
                              alt={member.full_name}
                              className="h-7 w-7 rounded-full border border-zinc-200 object-cover"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-zinc-100 text-[11px] font-semibold text-zinc-700">
                              {getInitials(member.full_name)}
                            </div>
                          )}
                          <div>
                            <p className="font-medium text-zinc-900">
                              {member.full_name}{' '}
                              {isSelf && (
                                <span className="ml-1 text-[10px] font-normal text-zinc-400">
                                  {t('common.you')}
                                </span>
                              )}
                            </p>
                            <p className="text-[11px] text-zinc-400">{member.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        {isAdmin ? (
                          <select
                            disabled={savingId === member.id}
                            value={member.role}
                            onChange={(e) =>
                              handleUpdate(member.id, { role: e.target.value as UserRole })
                            }
                            className="rounded-md border border-zinc-200 bg-white px-2 py-1 text-xs font-medium text-zinc-800 focus:border-indigo-500 focus:outline-none"
                          >
                            <option value="admin">{t('role.admin')}</option>
                            <option value="manager">{t('role.manager')}</option>
                            <option value="member">{t('role.member')}</option>
                          </select>
                        ) : (
                          <RoleBadge role={member.role} />
                        )}
                      </td>
                      <td className="px-4 py-3.5 tabular-nums text-zinc-700">
                        {member.owned_key_count}
                      </td>
                      <td className="px-4 py-3.5">
                        {member.is_active ? (
                          <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                            {t('status.active')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-md bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-600 ring-1 ring-inset ring-zinc-500/20">
                            <span className="h-1.5 w-1.5 rounded-full bg-zinc-400" />
                            {t('status.inactive')}
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 tabular-nums text-zinc-500">
                        {formatDate(member.created_at, locale, '—')}
                      </td>
                      {isAdmin && (
                        <td className="px-4 py-3.5 text-right">
                          <button
                            type="button"
                            disabled={isSelf || savingId === member.id}
                            onClick={() =>
                              handleUpdate(member.id, { is_active: !member.is_active })
                            }
                            className="rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            {member.is_active ? t('users.deactivate') : t('users.reactivate')}
                          </button>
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
    </div>
  );
};
