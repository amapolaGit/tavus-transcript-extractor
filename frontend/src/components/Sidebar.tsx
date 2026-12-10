import {
  ChevronRight,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  MessagesSquare,
  Settings2,
  Unplug,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import type { AuthUser, JobStatus, SessionInfo, View } from '../types';
import { Logo } from './Logo';

interface SidebarProps {
  view: View;
  onNavigate: (view: View) => void;
  session: SessionInfo | null;
  job: JobStatus | null;
  user: AuthUser;
  onLogout: () => void;
  onChangePassword: () => void;
  onDisconnect: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

interface NavItem {
  id: View;
  label: string;
  icon: typeof Settings2;
}

const NAV_SECTIONS: Array<{ label: string; items: NavItem[] }> = [
  {
    label: 'Centralita',
    items: [
      { id: 'dashboard', label: 'Panel', icon: LayoutDashboard },
      { id: 'conversations', label: 'Conversaciones', icon: MessagesSquare },
    ],
  },
  {
    label: 'Datos',
    items: [{ id: 'clients', label: 'Base de clientes', icon: Users }],
  },
  {
    label: 'Administración',
    items: [
      { id: 'users', label: 'Usuarios y roles', icon: UserCog },
      { id: 'config', label: 'Configuración', icon: Settings2 },
    ],
  },
];

export function Sidebar({
  view,
  onNavigate,
  session,
  job,
  user,
  onLogout,
  onChangePassword,
  onDisconnect,
  mobileOpen,
  onCloseMobile,
  collapsed,
  onToggleCollapse,
}: SidebarProps) {
  const available = job?.stats.available ?? 0;
  const running = job?.running ?? false;
  const isAdmin = user.role === 'admin';
  const sections = NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter((item) => {
      if (item.id === 'users' || item.id === 'config') return isAdmin;
      return true;
    }),
  })).filter((section) => section.items.length > 0);
  const displayName = user.name || user.email;
  const initials = displayName.slice(0, 2).toUpperCase();

  const content = (isCollapsed: boolean) => (
    <div className="relative flex h-full flex-col overflow-hidden rounded-[20px] border border-line bg-white">
      <div
        className={`flex min-h-[90px] shrink-0 items-center gap-2 px-4 pb-3 pt-4 ${
          isCollapsed ? 'justify-center px-2' : 'justify-between'
        }`}
      >
        {!isCollapsed && <Logo />}
        <button
          type="button"
          onClick={onCloseMobile}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-[#c7d5e2] bg-white text-brand-800 transition hover:bg-[#f8fafc] lg:hidden"
          aria-label="Cerrar menú"
        >
          <X size={18} strokeWidth={1.75} />
        </button>
        <button
          type="button"
          onClick={onToggleCollapse}
          className="hidden h-11 w-11 shrink-0 place-items-center rounded-xl border border-[#c7d5e2] bg-white text-brand-800 transition hover:bg-[#f8fafc] lg:grid"
          aria-label={isCollapsed ? 'Expandir menú' : 'Contraer menú'}
          aria-expanded={!isCollapsed}
        >
          <Menu size={18} strokeWidth={1.75} />
        </button>
      </div>

      <div className="mx-4 h-px bg-[#edf1f5]" />

      <nav className="min-h-0 flex-1 overflow-y-auto px-2 py-2" aria-label="Navegación principal">
        {sections.map((section) => (
          <div key={section.label} className="mb-1">
            {!isCollapsed && (
              <p className="px-3 pb-1 pt-2.5 text-[11px] font-bold uppercase tracking-[0.04em] text-[#33506f]">
                {section.label}
              </p>
            )}
            <ul className="space-y-0.5">
              {section.items.map((item) => {
                const active = view === item.id;
                const Icon = item.icon;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate(item.id);
                        onCloseMobile();
                      }}
                      title={isCollapsed ? item.label : undefined}
                      aria-current={active ? 'page' : undefined}
                      className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-1.5 text-left text-[14px] transition ${
                        active
                          ? 'bg-brand-400 font-bold text-brand-900'
                          : 'font-normal text-brand-800 hover:bg-[#f8fafc]'
                      } ${isCollapsed ? 'justify-center px-1.5' : ''}`}
                    >
                      <Icon
                        size={20}
                        strokeWidth={1.75}
                        className={`shrink-0 ${active ? 'text-brand-900' : 'text-brand-800'}`}
                      />
                      {!isCollapsed && <span className="min-w-0 flex-1 truncate">{item.label}</span>}
                      {!isCollapsed && item.id === 'conversations' && available > 0 ? (
                        <span className="grid h-6 min-w-6 shrink-0 place-items-center rounded-full bg-[#fff2d9] px-1.5 text-[12px] font-bold text-[#8a5300]">
                          {available}
                        </span>
                      ) : !isCollapsed && active ? (
                        <ChevronRight size={15} className="shrink-0 text-brand-900/70" />
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className={`mt-auto shrink-0 space-y-2.5 ${isCollapsed ? 'p-2' : 'p-3'}`}>
        {running && (
          <div
            className={`flex items-center gap-2.5 rounded-xl border border-brand-200 bg-brand-100 px-3 py-2.5 ${
              isCollapsed ? 'justify-center px-2' : ''
            }`}
          >
            <span className="relative flex h-2 w-2 shrink-0">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand-500 opacity-70" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-brand-500" />
            </span>
            {!isCollapsed && (
              <div className="min-w-0">
                <div className="text-[12px] font-bold text-brand-800">Extrayendo</div>
                <div className="truncate text-[11px] text-brand-700/80">
                  {job?.stats.processed ?? 0} de {job?.stats.total ?? 0} conversaciones
                </div>
              </div>
            )}
          </div>
        )}

        {session ? (
          <div className={`rounded-xl border border-line bg-white ${isCollapsed ? 'p-2' : 'p-3'}`}>
            <div className={`flex items-start gap-2 ${isCollapsed ? 'justify-center' : 'justify-between'}`}>
              <div className={`flex min-w-0 items-center gap-2.5 ${isCollapsed ? 'justify-center' : ''}`}>
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-100 text-[12px] font-bold text-brand-700">
                  {session.pal.palName.slice(0, 2).toUpperCase()}
                </span>
                {!isCollapsed && (
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-bold text-brand-900">{session.pal.palName}</div>
                    <div className="truncate font-mono text-[11px] text-[#5b6f86]">{session.pal.palId}</div>
                  </div>
                )}
              </div>
              {!isCollapsed && isAdmin && (
                <button
                  type="button"
                  onClick={onDisconnect}
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[#5b6f86] transition hover:bg-rose-50 hover:text-rose-600"
                  title="Desconectar Tavus (los datos quedan en MySQL)"
                  aria-label="Desconectar Tavus"
                >
                  <Unplug size={14} />
                </button>
              )}
            </div>
            {!isCollapsed && (
              <div className="mt-2.5 flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                API conectada
              </div>
            )}
          </div>
        ) : (
          !isCollapsed && (
            <div className="rounded-xl border border-dashed border-[#c7d5e2] px-3 py-3 text-[12px] leading-relaxed text-[#5b6f86]">
              Configura tu API Key y PAL ID para comenzar.
            </div>
          )
        )}

        {isCollapsed ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-line bg-soft p-2">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-800 text-[11.5px] font-bold text-white">
              {initials}
            </span>
            <div className="flex flex-col items-center gap-1">
              <button
                type="button"
                onClick={onChangePassword}
                className="grid h-8 w-8 place-items-center rounded-lg text-[#5b6f86] transition hover:bg-white hover:text-brand-800"
                title="Cambiar mi contraseña"
                aria-label="Cambiar contraseña"
              >
                <KeyRound size={14} />
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="grid h-8 w-8 place-items-center rounded-lg text-[#5b6f86] transition hover:bg-rose-50 hover:text-rose-600"
                title="Cerrar sesión de la aplicación"
                aria-label="Cerrar sesión"
              >
                <LogOut size={14} />
              </button>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-line bg-soft p-2.5">
            <div className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-800 text-[11.5px] font-bold text-white">
                {initials}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12.5px] font-bold text-brand-900">{displayName}</div>
                <div className="truncate text-[11px] text-[#5b6f86]">{user.email}</div>
              </div>
            </div>
            <div className="mt-2 flex items-center justify-between gap-2 border-t border-[#e2eaf2] pt-2">
              <span
                className={`inline-flex rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
                  isAdmin ? 'bg-[#fff2d9] text-[#8a5300]' : 'bg-brand-100 text-brand-700'
                }`}
              >
                {isAdmin ? 'Administrador' : 'Usuario'}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onChangePassword}
                  className="grid h-7 w-7 place-items-center rounded-lg text-[#5b6f86] transition hover:bg-white hover:text-brand-800"
                  title="Cambiar mi contraseña"
                  aria-label="Cambiar contraseña"
                >
                  <KeyRound size={13} />
                </button>
                <button
                  type="button"
                  onClick={onLogout}
                  className="grid h-7 w-7 place-items-center rounded-lg text-[#5b6f86] transition hover:bg-rose-50 hover:text-rose-600"
                  title="Cerrar sesión de la aplicación"
                  aria-label="Cerrar sesión"
                >
                  <LogOut size={13} />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside
        className={`fixed bottom-4 left-4 top-4 z-40 hidden transition-[width] duration-200 lg:block ${
          collapsed ? 'w-[76px]' : 'w-[240px]'
        }`}
      >
        {content(collapsed)}
      </aside>

      <div
        className={`fixed inset-0 z-50 lg:hidden ${mobileOpen ? 'pointer-events-auto' : 'pointer-events-none'}`}
        aria-hidden={!mobileOpen}
      >
        <div
          onClick={onCloseMobile}
          className={`absolute inset-0 bg-[#0b1e3a]/45 backdrop-blur-sm transition-opacity duration-200 ${
            mobileOpen ? 'opacity-100' : 'opacity-0'
          }`}
        />
        <div
          className={`absolute inset-y-0 left-0 w-[286px] p-3 shadow-float transition-transform duration-300 ${
            mobileOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {content(false)}
        </div>
      </div>
    </>
  );
}
