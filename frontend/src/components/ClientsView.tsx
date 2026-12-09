import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownWideNarrow,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Inbox,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { downloadSheetCsv, fetchSheet, fetchSheetTabs } from '../api';
import type { SheetTable, SheetTabInfo } from '../types';
import { formatDate } from '../lib/format';
import { ClientStatusBadge } from './ClientStatusBadge';

interface ClientsViewProps {
  notify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

const PAGE_SIZE = 25;

export function ClientsView({ notify }: ClientsViewProps) {
  const [tabs, setTabs] = useState<SheetTabInfo[]>([]);
  const [activeTab, setActiveTab] = useState('Enviados');
  const [table, setTable] = useState<SheetTable | null>(null);
  const [spreadsheetUrl, setSpreadsheetUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setLoading(true);
      setError(null);
      try {
        const info = await fetchSheetTabs();
        if (cancelled) return;
        setTabs(info.tabs);
        setSpreadsheetUrl(info.spreadsheetUrl);
        const preferred =
          info.tabs.find((tab) => normalizeKey(tab.name) === 'enviados') ?? info.tabs[0];
        if (!preferred) {
          setError('La hoja de Google no tiene pestañas disponibles.');
          return;
        }
        setActiveTab(preferred.name);
        const response = await fetchSheet(preferred.name);
        if (cancelled) return;
        setTable(response.table);
        setTabs(response.tabs);
        setSpreadsheetUrl(response.spreadsheetUrl);
      } catch (err) {
        if (!cancelled) setError(messageOf(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const filteredRows = useMemo(() => {
    if (!table) return [];
    const query = normalizeSearch(search.trim());
    if (!query) return table.rows;
    return table.rows.filter((row) => normalizeSearch(row.join(' ')).includes(query));
  }, [table, search]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filteredRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [search, activeTab]);

  async function loadTab(tab: string, refresh = false): Promise<void> {
    setLoading(true);
    setError(null);
    try {
      const response = await fetchSheet(tab, refresh);
      setTable(response.table);
      setTabs(response.tabs);
      setSpreadsheetUrl(response.spreadsheetUrl);
      setActiveTab(response.table.tab);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleExport(): Promise<void> {
    setExporting(true);
    try {
      await downloadSheetCsv(activeTab);
      notify('success', 'CSV generado', `Se descargo la pestaña ${activeTab}.`);
    } catch (err) {
      notify('error', 'No se pudo exportar', messageOf(err));
    } finally {
      setExporting(false);
    }
  }

  const currentTab = tabs.find((tab) => tab.name === activeTab);
  const openUrl = table?.spreadsheetUrl ?? spreadsheetUrl;

  return (
    <div className="animate-fade-up space-y-4">
      <section className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-panel sm:p-6">
        <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-brand-100/40 blur-3xl" />
        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex gap-3.5">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100">
              <Users size={20} />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[18px] font-bold tracking-tight text-slate-900">Base de clientes</h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 ring-1 ring-inset ring-slate-200">
                  <ShieldCheck size={10} />
                  Solo lectura
                </span>
              </div>
              <p className="mt-1 max-w-xl text-[12.5px] leading-relaxed text-slate-500">
                Datos de contacto y seguimiento leidos directamente de Google Sheets y cruzados con las
                conversaciones por <span className="font-mono text-[11.5px] text-slate-600">ID conversación</span>.
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                {currentTab && (
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 size={11} className="text-emerald-500" />
                    {currentTab.name}
                  </span>
                )}
                {table && (
                  <span className="inline-flex items-center gap-1.5">
                    <RefreshCw size={10} />
                    Actualizado: {formatDate(table.fetchedAt)}
                  </span>
                )}
                {table && <span>{table.rows.length} registros</span>}
                {table && (
                  <span className="inline-flex items-center gap-1.5 text-emerald-600">
                    <ArrowDownWideNarrow size={10} />
                    Mas recientes primero
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadTab(activeTab, true)}
              disabled={loading}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[12px] font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
              Actualizar
            </button>
            <button
              type="button"
              onClick={handleExport}
              disabled={exporting || !table}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[12px] font-semibold text-slate-600 transition hover:border-amber-200 hover:bg-amber-50 hover:text-amber-700 disabled:opacity-50"
            >
              {exporting ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />}
              Exportar CSV
            </button>
            {openUrl && (
              <a
                href={openUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-[12px] font-semibold text-white transition hover:bg-slate-800"
              >
                <ExternalLink size={12} />
                Abrir en Google Sheets
              </a>
            )}
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-panel">
        <div className="border-b border-slate-100 px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {tabs.map((tab) => {
                const active = tab.name === activeTab;
                return (
                  <button
                    key={tab.name}
                    type="button"
                    onClick={() => {
                      if (tab.name === activeTab && table) return;
                      void loadTab(tab.name);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold transition ${
                      active
                        ? 'bg-slate-900 text-white shadow-sm'
                        : 'border border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-slate-700'
                    }`}
                  >
                    {tab.name}
                    {active && table && (
                      <span className="rounded-full bg-white/15 px-1.5 text-[10px] font-bold text-white/80">
                        {table.rows.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="relative w-full sm:w-64">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Buscar en la hoja..."
                className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50/60 pl-9 pr-3 text-[13px] text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-brand-300 focus:bg-white focus:ring-2 focus:ring-brand-100"
              />
            </div>
          </div>
        </div>

        {error && (
          <div className="mx-4 mt-4 flex flex-col gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 sm:mx-5 sm:flex-row sm:items-center">
            <div className="flex flex-1 items-start gap-2.5">
              <AlertTriangle size={15} className="mt-0.5 shrink-0 text-rose-500" />
              <div>
                <div className="text-[12.5px] font-semibold text-rose-800">No se pudo leer Google Sheets</div>
                <p className="mt-0.5 text-[11.5px] leading-relaxed text-rose-700/80">{error}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void loadTab(activeTab, true)}
              className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-3 text-[11.5px] font-semibold text-white transition hover:bg-rose-700"
            >
              <RefreshCw size={11} />
              Reintentar
            </button>
          </div>
        )}

        {loading && !table ? (
          <div className="space-y-2 p-5">
            {[0, 1, 2, 3, 4].map((index) => (
              <div key={index} className="skeleton h-9 w-full rounded-lg" />
            ))}
          </div>
        ) : table && table.rows.length === 0 ? (
          <EmptyState message="La pestaña no tiene registros." />
        ) : table ? (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[1150px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/60 text-[11px] font-bold uppercase tracking-[0.07em] text-slate-400">
                    {table.headers.map((header, headerIndex) => (
                      <th key={`${header}-${headerIndex}`} className="whitespace-nowrap px-3 py-2.5 first:pl-5 last:pr-5">
                        {isDateColumn(header) ? (
                          <span className="inline-flex items-center gap-1">
                            {header}
                            <ArrowDownWideNarrow size={10} className="text-emerald-500" />
                          </span>
                        ) : (
                          header
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pageRows.map((row, rowIndex) => (
                    <tr key={`${table.tab}-${rowIndex}`} className="align-top transition hover:bg-slate-50/60">
                      {table.headers.map((header, columnIndex) => (
                        <td
                          key={`${header}-${columnIndex}`}
                          className={`px-3 py-3 text-[12.5px] leading-relaxed text-slate-600 first:pl-5 last:pr-5 ${
                            isWideColumn(header) ? 'min-w-[240px] max-w-[380px] whitespace-pre-wrap' : 'whitespace-nowrap'
                          }`}
                        >
                          {renderSheetCell(header, row[columnIndex] ?? '')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="space-y-2 p-3 md:hidden">
              {pageRows.map((row, rowIndex) => (
                <SheetMobileRow
                  key={`${table.tab}-${rowIndex}`}
                  headers={table.headers}
                  row={row}
                />
              ))}
            </div>

            {filteredRows.length === 0 && (
              <EmptyState message="Ningun registro coincide con la busqueda." />
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 sm:px-5">
              <div className="text-[11.5px] text-slate-400">
                {filteredRows.length > 0
                  ? `Mostrando ${(safePage - 1) * PAGE_SIZE + 1}-${Math.min(safePage * PAGE_SIZE, filteredRows.length)} de ${filteredRows.length}`
                  : 'Sin resultados'}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPage((value) => Math.max(1, value - 1))}
                  disabled={safePage <= 1}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-[11.5px] font-semibold text-slate-500 transition hover:bg-slate-50 disabled:opacity-40"
                >
                  <ChevronLeft size={12} />
                  Anterior
                </button>
                <span className="px-1 text-[11.5px] font-semibold text-slate-600">
                  {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  onClick={() => setPage((value) => Math.min(totalPages, value + 1))}
                  disabled={safePage >= totalPages}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-[11.5px] font-semibold text-slate-500 transition hover:bg-slate-50 disabled:opacity-40"
                >
                  Siguiente
                  <ChevronRight size={12} />
                </button>
              </div>
            </div>
          </>
        ) : (
          <EmptyState message="No hay datos disponibles." />
        )}
      </section>

      <p className="px-1 text-[11px] leading-relaxed text-slate-400">
        La hoja se consulta en modo lectura con una cuenta de servicio. Las filas no se almacenan en disco:
        solo se mantienen en cache durante unos segundos. El cruce con Tavus usa la columna{' '}
        <span className="font-mono text-[11px]">ID conversación</span>.
      </p>
    </div>
  );
}

function SheetMobileRow({ headers, row }: { headers: string[]; row: string[] }) {
  const nameIndex = headers.findIndex((header) => normalizeKey(header) === 'nombre');
  const companyIndex = headers.findIndex((header) => normalizeKey(header) === 'empresa');
  const idIndex = headers.findIndex((header) => normalizeKey(header) === 'idconversacion');
  const dateIndex = headers.findIndex((header) => isDateColumn(header));

  const title = row[nameIndex >= 0 ? nameIndex : idIndex >= 0 ? idIndex : 0] || 'Registro';
  const company = companyIndex >= 0 ? row[companyIndex] : '';
  const date = dateIndex >= 0 ? row[dateIndex] : '';

  return (
    <details className="group rounded-xl border border-slate-200 bg-white p-3.5">
      <summary className="flex cursor-pointer list-none items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{date}</div>
          <div className="mt-0.5 truncate text-[13px] font-semibold text-slate-800">{title}</div>
          <div className="mt-0.5 truncate text-[11px] text-slate-400">
            {[company, row[idIndex >= 0 ? idIndex : -1]].filter(Boolean).join(' · ')}
          </div>
        </div>
        <ChevronDown size={15} className="mt-1 shrink-0 text-slate-400 transition group-open:rotate-180" />
      </summary>
      <dl className="mt-3 space-y-2 border-t border-slate-100 pt-3">
        {headers.map((header, index) => (
          <div key={`${header}-${index}`} className="grid grid-cols-[110px_1fr] gap-2">
            <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{header}</dt>
            <dd className="min-w-0 text-[11.5px] leading-relaxed text-slate-600">
              {renderSheetCell(header, row[index] ?? '')}
            </dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

function renderSheetCell(header: string, value: string) {
  const key = normalizeKey(header);
  const text = value.trim();

  if (!text) return <span className="text-slate-300">—</span>;

  if (key.includes('enviocorreo') || key.includes('enviowhatsapp')) {
    return <ClientStatusBadge value={text} />;
  }

  if (key.includes('linkarchivopdf') && /^https?:\/\//i.test(text)) {
    return (
      <a
        href={text}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1 font-semibold text-brand-600 underline decoration-brand-200 underline-offset-2 hover:text-brand-800"
      >
        <FileText size={10} />
        Abrir PDF
        <ExternalLink size={9} />
      </a>
    );
  }

  if (key === 'correo' || key === 'email') {
    return (
      <a href={`mailto:${text}`} className="text-slate-600 underline decoration-slate-200 underline-offset-2 hover:text-brand-700">
        {text}
      </a>
    );
  }

  return <span>{text}</span>;
}

function isWideColumn(header: string): boolean {
  const key = normalizeKey(header);
  return key.includes('motivo') || key.includes('novedad') || key.includes('observ');
}

function isDateColumn(header: string): boolean {
  const key = normalizeKey(header);
  return key.includes('fecha') || key.includes('date') || key.includes('created');
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-5 py-14 text-center">
      <span className="grid h-11 w-11 place-items-center rounded-xl bg-slate-50 text-slate-300 ring-1 ring-slate-100">
        <Inbox size={20} />
      </span>
      <p className="text-[12.5px] font-medium text-slate-500">{message}</p>
      <p className="text-[11px] text-slate-400">Usa el boton Actualizar o revisa la hoja de Google.</p>
    </div>
  );
}

function normalizeKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Ocurrio un error inesperado.';
}
