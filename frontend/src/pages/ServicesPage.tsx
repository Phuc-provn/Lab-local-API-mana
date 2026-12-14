import React, { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Power, RefreshCw, Server, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { servicesApi } from '../lib/api';
import type { ApiService } from '../types/api';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';
import { ServiceCategoryBadge } from '../components/ServiceScopePicker';

const CATEGORIES = ['compute', 'edge', 'iot', 'data', 'general'] as const;

export const ServicesPage: React.FC = () => {
  const { isAdmin, isManagerOrAdmin } = useAuth();
  const { t } = useI18n();
  const [services, setServices] = useState<ApiService[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Add / Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ApiService | null>(null);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [category, setCategory] = useState<string>('compute');
  const [endpointPrefix, setEndpointPrefix] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Delete modal
  const [deleteTarget, setDeleteTarget] = useState<ApiService | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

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
    setCategory('compute');
    setEndpointPrefix('/api/v1/lab/services/');
    setDescription('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (svc: ApiService) => {
    setEditing(svc);
    setName(svc.name);
    setSlug(svc.slug);
    setCategory(svc.category);
    setEndpointPrefix(svc.endpoint_prefix);
    setDescription(svc.description || '');
    setFormError(null);
    setModalOpen(true);
  };

  const handleSlugChange = (val: string) => {
    const cleaned = val.toLowerCase().replace(/[^a-z0-9_-]/g, '');
    setSlug(cleaned);
    if (!editing) {
      setEndpointPrefix(`/api/v1/lab/services/${cleaned}`);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      if (editing) {
        await servicesApi.update(editing.id, {
          name: name.trim(),
          category,
          endpoint_prefix: endpointPrefix.trim(),
          description: description.trim(),
        });
      } else {
        await servicesApi.create({
          name: name.trim(),
          slug: slug.trim(),
          category,
          endpoint_prefix: endpointPrefix.trim(),
          description: description.trim() || undefined,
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
                  <th className="px-4 py-3">{t('services.col.endpoint')}</th>
                  <th className="px-4 py-3">{t('services.col.keys')}</th>
                  <th className="px-4 py-3">{t('services.col.status')}</th>
                  {isAdmin && <th className="px-4 py-3 text-right">{t('services.col.actions')}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 bg-white">
                {services.map((svc) => (
                  <tr key={svc.id} className="transition hover:bg-zinc-50/70">
                    <td className="max-w-sm px-4 py-3.5">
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
                      <code className="rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 font-mono text-[11px] text-zinc-700">
                        {svc.endpoint_prefix}
                      </code>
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
                ))}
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
      >
        <form onSubmit={handleSave} className="space-y-4">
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
              {t('services.modal.endpointLabel')}
            </label>
            <input
              type="text"
              required
              value={endpointPrefix}
              onChange={(e) => setEndpointPrefix(e.target.value)}
              placeholder={t('services.modal.endpointPlaceholder')}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs text-zinc-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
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
