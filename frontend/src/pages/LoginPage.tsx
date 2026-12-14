import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { GoogleLogin, GoogleOAuthProvider } from '@react-oauth/google';
import { AlertCircle, Lock, ShieldCheck, Wrench } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { ApiError } from '../lib/api';
import type { UserRole } from '../types/api';

export const LoginPage: React.FC = () => {
  const { authConfig, loginWithGoogle, loginWithDevRole } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const clientId = authConfig?.google_client_id?.trim() || '';
  const isGoogleConfigured =
    Boolean(clientId) && !clientId.startsWith('your-google-oauth-client-id');

  const handleGoogleSuccess = async (credential?: string) => {
    if (!credential) {
      setError(t('login.errorNoToken'));
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await loginWithGoogle(credential);
      navigate('/', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError(t('login.errorBackend'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDevLogin = async (role: UserRole) => {
    setError(null);
    setSubmitting(true);
    try {
      await loginWithDevRole(role);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : t('login.errorBackend'));
    } finally {
      setSubmitting(false);
    }
  };

  const roleLabels: Record<UserRole, string> = {
    admin: t('role.admin'),
    manager: t('role.manager'),
    member: t('role.member'),
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-zinc-50 px-4 py-12">
      <div className="absolute right-5 top-5">
        <LanguageSwitcher />
      </div>

      <div className="w-full max-w-md rounded-xl border border-zinc-200 bg-white p-8 shadow-sm">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-zinc-900 text-white">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <h1 className="mt-4 text-lg font-semibold tracking-tight text-zinc-900">
            {t('app.name')}
          </h1>
          <p className="mt-1 text-sm text-zinc-500">{t('app.subtitle')}</p>
        </div>

        <div className="mt-7 space-y-4">
          {error && (
            <div className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs text-rose-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          {isGoogleConfigured ? (
            <div className="flex flex-col items-center">
              <GoogleOAuthProvider clientId={clientId}>
                <div className={submitting ? 'pointer-events-none opacity-60' : ''}>
                  <GoogleLogin
                    onSuccess={(res) => handleGoogleSuccess(res.credential)}
                    onError={() => setError(t('login.errorCancelled'))}
                    theme="outline"
                    size="large"
                    text="signin_with"
                    shape="rectangular"
                    width="340"
                  />
                </div>
              </GoogleOAuthProvider>
            </div>
          ) : (
            <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-left">
              <p className="text-xs font-semibold text-zinc-800">
                {t('login.notConfiguredTitle')}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-zinc-600">
                {t('login.notConfiguredDesc')}
              </p>
            </div>
          )}

          {authConfig?.dev_auth_enabled && (
            <div className="mt-5 border-t border-zinc-200 pt-5">
              <div className="mb-2.5 flex items-center gap-1.5 text-xs font-medium text-zinc-500">
                <Wrench className="h-3.5 w-3.5" />
                {t('login.devPreview')}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(['admin', 'manager', 'member'] as UserRole[]).map((role) => (
                  <button
                    key={role}
                    type="button"
                    disabled={submitting}
                    onClick={() => handleDevLogin(role)}
                    className="rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-xs font-medium text-zinc-700 transition hover:border-zinc-300 hover:bg-zinc-50 disabled:opacity-50"
                  >
                    {roleLabels[role]}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="mt-7 border-t border-zinc-100 pt-4">
          <div className="flex items-center justify-center gap-1.5 text-[11px] text-zinc-400">
            <Lock className="h-3 w-3" />
            <span>{t('login.restrictedNote')}</span>
          </div>
          {authConfig &&
            authConfig.allowed_domains.filter((d) => d !== '*').length > 0 && (
              <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                {authConfig.allowed_domains
                  .filter((d) => d !== '*')
                  .map((domain) => (
                    <span
                      key={domain}
                      className="rounded bg-zinc-100 px-2 py-0.5 font-mono text-[11px] text-zinc-600"
                    >
                      @{domain}
                    </span>
                  ))}
              </div>
            )}
        </div>
      </div>

      <p className="mt-6 text-center text-xs text-zinc-400">{t('app.footerNote')}</p>
    </div>
  );
};
