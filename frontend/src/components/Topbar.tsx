import { FileSpreadsheet, FileText, Loader2, Menu } from 'lucide-react';
import type { ExportKind } from '../api';
import type { AuthUser, SessionInfo } from '../types';
import mascot from '../assets/octopus-mascot.png';

interface TopbarProps {
  title: string;
  subtitle: string;
  section: string;
  crumb: string;
  session: SessionInfo | null;
  user: AuthUser | null;
  available: number;
  exporting: ExportKind | null;
  onMenu: () => void;
  onExport: (kind: ExportKind) => void;
}

export function Topbar({
  title,
  subtitle,
  section,
  crumb,
  session,
  user,
  available,
  exporting,
  onMenu,
  onExport,
}: TopbarProps) {
  const canExport = available > 0;
  const displayName = user?.name || user?.email || 'Invitado';
  const roleLabel = user?.role === 'admin' ? 'Administrador' : 'Usuario';

  return (
    <header className="rounded-[20px] bg-brand-400 px-4 py-2 sm:px-6">
      <div className="flex min-h-[64px] items-center gap-3 sm:gap-4">
        <button
          type="button"
          onClick={onMenu}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-white/60 bg-white/75 text-brand-800 transition hover:bg-white lg:hidden"
          aria-label="Abrir menú"
        >
          <Menu size={18} strokeWidth={1.75} />
        </button>

        <div className="min-w-0 flex-1">
          <p className="truncate text-[12.5px] font-bold text-brand-800">
            {section} <span aria-hidden>›</span> {crumb}
          </p>
          <h1 className="mt-0.5 truncate text-[20px] font-extrabold leading-tight tracking-tight text-brand-900 sm:text-[22px]">
            {title}
          </h1>
          <p className="mt-0.5 hidden truncate text-[12.5px] text-brand-800/80 sm:block">{subtitle}</p>
        </div>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          {canExport && (
            <div className="hidden items-center gap-1 rounded-xl border border-white/50 bg-white/70 p-1 sm:flex">
              <button
                type="button"
                onClick={() => onExport('excel')}
                disabled={exporting !== null}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-bold text-brand-800 transition hover:bg-white disabled:opacity-60"
                title="Exportar todas las transcripciones a Excel"
              >
                {exporting === 'excel' ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <FileSpreadsheet size={14} className="text-emerald-700" />
                )}
                <span className="hidden md:inline">Excel</span>
              </button>
              <span className="h-4 w-px bg-brand-800/15" />
              <button
                type="button"
                onClick={() => onExport('csv')}
                disabled={exporting !== null}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-bold text-brand-800 transition hover:bg-white disabled:opacity-60"
                title="Exportar todas las transcripciones a CSV"
              >
                {exporting === 'csv' ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <FileText size={14} className="text-amber-700" />
                )}
                <span className="hidden md:inline">CSV</span>
              </button>
            </div>
          )}

          {session && (
            <span
              className="hidden h-8 items-center gap-2 rounded-full bg-soft px-3 text-[12.5px] font-bold text-brand-900 md:inline-flex"
              title={`PAL ${session.pal.palId}`}
            >
              <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden />
              API conectada
            </span>
          )}

          <div className="flex h-14 items-center gap-2.5 rounded-full bg-white/75 pl-4 pr-1 sm:gap-3">
            <div className="hidden flex-col items-end leading-tight sm:flex">
              <strong className="max-w-[160px] truncate text-[14px] font-bold text-brand-900">
                {displayName}
              </strong>
              <span className="text-[12px] text-[#33506f]">{roleLabel}</span>
            </div>
            <span className="grid h-[46px] w-[46px] shrink-0 place-items-center overflow-hidden rounded-full border-2 border-white bg-brand-800">
              <img src={mascot} alt="" aria-hidden className="w-7" />
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}
