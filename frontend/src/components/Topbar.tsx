import { FileSpreadsheet, FileText, Loader2, Menu, Radio } from 'lucide-react';
import type { ExportKind } from '../api';
import type { SessionInfo } from '../types';

interface TopbarProps {
  title: string;
  subtitle: string;
  session: SessionInfo | null;
  available: number;
  exporting: ExportKind | null;
  onMenu: () => void;
  onExport: (kind: ExportKind) => void;
}

export function Topbar({
  title,
  subtitle,
  session,
  available,
  exporting,
  onMenu,
  onExport,
}: TopbarProps) {
  const canExport = available > 0;

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-canvas/80 backdrop-blur-xl">
      <div className="flex min-h-[76px] items-center gap-4 px-4 py-3 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={onMenu}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:bg-slate-50 lg:hidden"
          aria-label="Abrir menu"
        >
          <Menu size={18} />
        </button>

        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[19px] font-bold tracking-tight text-slate-900 sm:text-[21px]">{title}</h1>
          <p className="mt-0.5 hidden truncate text-[12px] text-slate-500 sm:block">{subtitle}</p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {canExport && (
            <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
              <button
                type="button"
                onClick={() => onExport('excel')}
                disabled={exporting !== null}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[11.5px] font-semibold text-slate-700 transition hover:bg-emerald-50 hover:text-emerald-700 disabled:opacity-60"
                title="Exportar todas las transcripciones a Excel"
              >
                {exporting === 'excel' ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <FileSpreadsheet size={14} className="text-emerald-600" />
                )}
                <span className="hidden md:inline">Excel</span>
              </button>
              <span className="h-4 w-px bg-slate-200" />
              <button
                type="button"
                onClick={() => onExport('csv')}
                disabled={exporting !== null}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[11.5px] font-semibold text-slate-700 transition hover:bg-amber-50 hover:text-amber-700 disabled:opacity-60"
                title="Exportar todas las transcripciones a CSV"
              >
                {exporting === 'csv' ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <FileText size={14} className="text-amber-600" />
                )}
                <span className="hidden md:inline">CSV</span>
              </button>
            </div>
          )}

          {session && (
            <div className="hidden items-center gap-2 rounded-xl border border-emerald-200/70 bg-emerald-50/70 px-3 py-2 sm:flex">
              <Radio size={13} className="text-emerald-600" />
              <div className="leading-tight">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700">
                  API conectada
                </div>
                <div className="max-w-[150px] truncate font-mono text-[9.5px] text-emerald-800/60">
                  {session.pal.palId}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
