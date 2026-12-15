import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Activity,
  BookOpen,
  Inbox,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Server,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import type { TranslationKey } from '../i18n/translations';
import { requestsApi } from '../lib/api';
import { getInitials } from '../lib/format';
import { RoleBadge } from './Badge';
import { LanguageSwitcher } from './LanguageSwitcher';

interface NavItem {
  to: string;
  labelKey: TranslationKey;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
  visible: boolean;
}

const routeMetaKeys: Record<string, { title: TranslationKey; subtitle: TranslationKey }> = {
  '/': { title: 'route.dashboard.title', subtitle: 'route.dashboard.subtitle' },
  '/keys': { title: 'route.keys.title', subtitle: 'route.keys.subtitle' },
  '/services': { title: 'route.services.title', subtitle: 'route.services.subtitle' },
  '/requests': { title: 'route.requests.title', subtitle: 'route.requests.subtitle' },
  '/logs': { title: 'route.logs.title', subtitle: 'route.logs.subtitle' },
  '/guide': { title: 'route.guide.title', subtitle: 'route.guide.subtitle' },
  '/security': { title: 'route.security.title', subtitle: 'route.security.subtitle' },
  '/users': { title: 'route.users.title', subtitle: 'route.users.subtitle' },
};

export const Layout: React.FC = () => {
  const { user, isManagerOrAdmin, logout } = useAuth();
  const { t } = useI18n();
  const location = useLocation();
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!isManagerOrAdmin) return;
    let active = true;
    requestsApi
      .list({ status: 'pending' })
      .then((items) => {
        if (active) setPendingCount(items.length);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isManagerOrAdmin, location.pathname]);

  const navItems: NavItem[] = [
    { to: '/', labelKey: 'nav.dashboard', icon: LayoutDashboard, visible: true },
    { to: '/keys', labelKey: 'nav.keys', icon: KeyRound, visible: true },
    { to: '/services', labelKey: 'nav.services', icon: Server, visible: true },
    {
      to: '/requests',
      labelKey: 'nav.requests',
      icon: Inbox,
      badge: isManagerOrAdmin && pendingCount > 0 ? pendingCount : undefined,
      visible: true,
    },
    { to: '/logs', labelKey: 'nav.logs', icon: Activity, visible: true },
    { to: '/guide', labelKey: 'nav.guide', icon: BookOpen, visible: true },
    { to: '/security', labelKey: 'nav.security', icon: Lock, visible: isManagerOrAdmin },
    { to: '/users', labelKey: 'nav.users', icon: Users, visible: isManagerOrAdmin },
  ];

  const meta = routeMetaKeys[location.pathname];

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white">
      <div className="flex h-14 items-center gap-2.5 border-b border-zinc-200 px-5">
        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-900 text-white">
          <ShieldCheck className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold tracking-tight text-zinc-900">
            {t('app.name')}
          </p>
          <p className="truncate text-[10px] font-medium uppercase tracking-wider text-zinc-400">
            {t('app.tagline')}
          </p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 px-3 py-4">
        {navItems
          .filter((item) => item.visible)
          .map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `group flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition ${
                    isActive
                      ? 'bg-zinc-100 text-zinc-900'
                      : 'text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span className="flex items-center gap-2.5">
                      <Icon
                        className={`h-4 w-4 ${
                          isActive ? 'text-indigo-600' : 'text-zinc-400 group-hover:text-zinc-600'
                        }`}
                      />
                      {t(item.labelKey)}
                    </span>
                    {item.badge !== undefined && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-amber-800">
                        {item.badge}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            );
          })}
      </nav>

      {user && (
        <div className="border-t border-zinc-200 p-3">
          <div className="flex items-center gap-2.5 rounded-lg px-2 py-2">
            {user.avatar_url ? (
              <img
                src={user.avatar_url}
                alt={user.full_name}
                className="h-8 w-8 rounded-full border border-zinc-200 object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-xs font-semibold text-zinc-700">
                {getInitials(user.full_name)}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-zinc-900">{user.full_name}</p>
              <p className="truncate text-[11px] text-zinc-500">{user.email}</p>
            </div>
          </div>
          <div className="mt-1.5 flex items-center justify-between px-2">
            <RoleBadge role={user.role} />
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900"
            >
              <LogOut className="h-3.5 w-3.5" />
              {t('nav.signOut')}
            </button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex min-h-screen bg-zinc-50">
      {/* Desktop Sidebar */}
      <aside className="hidden w-60 shrink-0 border-r border-zinc-200 lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-zinc-950/30"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-64 border-r border-zinc-200 bg-white shadow-xl">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute right-3 top-3.5 rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600"
            >
              <X className="h-4 w-4" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-zinc-200 bg-white/90 px-4 backdrop-blur lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-semibold text-zinc-900">
                {meta ? t(meta.title) : t('app.name')}
              </h1>
              <p className="hidden truncate text-xs text-zinc-500 sm:block">
                {meta ? t(meta.subtitle) : t('app.subtitle')}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5 text-xs text-zinc-500">
            <LanguageSwitcher />
            <span className="hidden items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1 font-mono text-[11px] text-zinc-600 md:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              {t('app.onPremBadge')}
            </span>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
