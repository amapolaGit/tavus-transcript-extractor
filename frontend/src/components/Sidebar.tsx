import {
  ChevronRight,
  Database,
  KeyRound,
  LayoutDashboard,
  LogOut,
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
}

const NAV_ITEMS: Array<{
  id: View;
  label: string;
  hint: string;
  icon: typeof Settings2;
}> = [
  { id: 'config', label: 'Configuracion', hint: 'Conexion con Tavus', icon: Settings2 },
  { id: 'dashboard', label: 'Panel', hint: 'Progreso y metricas', icon: LayoutDashboard },
  { id: 'conversations', label: 'Conversaciones', hint: 'Transcripciones', icon: MessagesSquare },
  { id: 'clients', label: 'Base de clientes', hint: 'Google Sheets', icon: Users },
  { id: 'users', label: 'Usuarios', hint: 'Accesos y roles', icon: UserCog },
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
}: SidebarProps) {
  const available = job?.stats.available ?? 0;
  const running = job?.running ?? false;
  const isAdmin = user.role === 'admin';
  const navItems = NAV_ITEMS.filter((item) => item.id !== 'users' || isAdmin);
  const displayName = user.name || user.email;
  const initials = displayName.slice(0, 2).toUpperCase();

  const content = (
    <div className="relative flex h-full flex-col overflow-hidden bg-[#0b1220]">
      <div className="pointer-events-none absolute -left-20 -top-24 h-64 w-64 rounded-full bg-brand-600/25 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-28 -right-24 h-64 w-64 rounded-full bg-cyan-500/10 blur-3xl" />

      <div className="relative flex items-center justify-between px-6 pb-7 pt-7">
        <Logo />
        <button
          type="button"
          onClick={onCloseMobile}
          className="grid h-9 w-9 place-items-center rounded-lg text-slate-400 transition hover:bg-white/5 hover:text-white lg:hidden"
          aria-label="Cerrar menu"
        >
          <X size={18} />
        </button>
      </div>

      <div className="relative px-4">
        <div className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
          Espacio de trabajo
        </div>
        <nav className="space-y-1">
          {navItems.map((item) => {
            const active = view === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onNavigate(item.id);
                  onCloseMobile();
                }}
                className={`group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                  active
                    ? 'bg-white/[0.08] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] ring-1 ring-white/10'
                    : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                }`}
              >
                <span
                  className={`grid h-8 w-8 place-items-center rounded-lg transition ${
                    active
                      ? 'bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-md shadow-brand-950/40'
                      : 'bg-white/[0.04] text-slate-400 group-hover:text-slate-200'
                  }`}
                >
                  <Icon size={16} strokeWidth={2} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-semibold">{item.label}</span>
                  <span className={`block truncate text-[10.5px] ${active ? 'text-slate-400' : 'text-slate-500'}`}>
                    {item.hint}
                  </span>
                </span>
                {item.id === 'conversations' && available > 0 ? (
                  <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300 ring-1 ring-emerald-400/20">
                    {available}
                  </span>
                ) : active ? (
                  <ChevronRight size={14} className="text-slate-500" />
                ) : null}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="relative mt-6 px-4">
        {running ? (
          <div className="flex items-center gap-2.5 rounded-xl border border-brand-400/20 bg-brand-500/10 px-3 py-2.5">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-brand-400" />
            </span>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-brand-200">Extrayendo</div>
              <div className="truncate text-[10px] text-brand-300/70">
                {job?.stats.processed ?? 0} de {job?.stats.total ?? 0} conversaciones
              </div>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2.5 rounded-xl border border-white/[0.06] bg-white/[0.03] px-3 py-2.5">
            <Database size={15} className="text-emerald-400" />
            <div>
              <div className="text-[11px] font-semibold text-slate-300">Persistencia MySQL</div>
              <div className="text-[10px] text-slate-500">Solo se sincronizan novedades</div>
            </div>
          </div>
        )}
      </div>

      <div className="relative mt-auto p-4">
        <div className="mb-2 flex items-center gap-2.5 rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2.5">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-brand-500 to-brand-700 text-[11px] font-bold text-white ring-1 ring-white/10">
            {initials}
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[11.5px] font-semibold text-white">{displayName}</div>
            <div className="truncate text-[9.5px] text-slate-500">{user.email}</div>
            <span
              className={`mt-1 inline-flex rounded-full px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider ring-1 ring-inset ${
                isAdmin
                  ? 'bg-amber-400/10 text-amber-300 ring-amber-400/20'
                  : 'bg-sky-400/10 text-sky-300 ring-sky-400/20'
              }`}
            >
              {isAdmin ? 'Administrador' : 'Usuario'}
            </span>
          </div>
          <div className="flex shrink-0 flex-col gap-1">
            <button
              type="button"
              onClick={onChangePassword}
              className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 transition hover:bg-white/5 hover:text-slate-200"
              title="Cambiar mi contraseña"
              aria-label="Cambiar contraseña"
            >
              <KeyRound size={14} />
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 transition hover:bg-rose-500/10 hover:text-rose-300"
              title="Cerrar sesion de la aplicacion"
              aria-label="Cerrar sesion"
            >
              <LogOut size={14} />
            </button>
          </div>
        </div>

        {session ? (
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.04] p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-slate-700 to-slate-800 text-[11px] font-bold text-white ring-1 ring-white/10">
                  {session.pal.palName.slice(0, 2).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <div className="truncate text-[12px] font-semibold text-white">{session.pal.palName}</div>
                  <div className="truncate font-mono text-[9.5px] text-slate-500">{session.pal.palId}</div>
                </div>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={onDisconnect}
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-500 transition hover:bg-rose-500/10 hover:text-rose-300"
                  title="Desconectar Tavus (los datos quedan en MySQL)"
                  aria-label="Desconectar Tavus"
                >
                  <Unplug size={14} />
                </button>
              )}
            </div>
            <div className="mt-3 flex items-center gap-1.5 text-[10px] text-emerald-300/90">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              API conectada
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-white/10 px-3.5 py-3 text-[11px] leading-relaxed text-slate-500">
            Configura tu API Key y PAL ID para comenzar.
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[264px] lg:block">{content}</aside>

      <div
        className={`fixed inset-0 z-50 lg:hidden ${mobileOpen ? 'pointer-events-auto' : 'pointer-events-none'}`}
        aria-hidden={!mobileOpen}
      >
        <div
          onClick={onCloseMobile}
          className={`absolute inset-0 bg-slate-950/60 backdrop-blur-sm transition-opacity duration-200 ${
            mobileOpen ? 'opacity-100' : 'opacity-0'
          }`}
        />
        <div
          className={`absolute inset-y-0 left-0 w-[286px] shadow-2xl transition-transform duration-300 ${
            mobileOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {content}
        </div>
      </div>
    </>
  );
}
