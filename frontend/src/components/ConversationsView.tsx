import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Brain,
  ChevronLeft,
  ChevronRight,
  Download,
  Inbox,
  Loader2,
  MessagesSquare,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import type { ConversationSummary, ExtractionStatus, JobStatus, SessionInfo } from '../types';
import { formatDate, formatDuration } from '../lib/format';
import { ExtractionBadge, TavusStatusBadge } from './Badge';

interface ConversationsViewProps {
  session: SessionInfo | null;
  job: JobStatus | null;
  conversations: ConversationSummary[];
  refreshing: boolean;
  starting: boolean;
  isAdmin: boolean;
  onOpen: (id: string) => void;
  onRefresh: () => void;
  onGoConfig: () => void;
  onStart: () => Promise<void>;
}

type FilterId = 'all' | ExtractionStatus | 'with_client' | 'with_perception';

const FILTERS: Array<{ id: FilterId; label: string }> = [
  { id: 'all', label: 'Todas' },
  { id: 'with_client', label: 'Con cliente' },
  { id: 'with_perception', label: 'Con percepcion' },
  { id: 'completed', label: 'Con transcripcion' },
  { id: 'no_transcript', label: 'Sin transcripcion' },
  { id: 'active', label: 'Activas' },
  { id: 'error', label: 'Errores' },
  { id: 'pending', label: 'Pendientes' },
];

const PAGE_SIZE = 20;

export function ConversationsView({
  session,
  job,
  conversations,
  refreshing,
  starting,
  isAdmin,
  onOpen,
  onRefresh,
  onGoConfig,
  onStart,
}: ConversationsViewProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterId>('all');
  const [page, setPage] = useState(1);

  const counts = useMemo(() => {
    const result: Record<string, number> = {
      all: conversations.length,
      with_client: 0,
      with_perception: 0,
    };
    for (const conversation of conversations) {
      result[conversation.extractionStatus] = (result[conversation.extractionStatus] ?? 0) + 1;
      if (conversation.client) result.with_client += 1;
      if (conversation.perception.status === 'available') result.with_perception += 1;
    }
    return result;
  }, [conversations]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return conversations.filter((conversation) => {
      if (filter === 'with_client' && !conversation.client) return false;
      if (filter === 'with_perception' && conversation.perception.status !== 'available') return false;
      if (
        filter !== 'all' &&
        filter !== 'with_client' &&
        filter !== 'with_perception' &&
        conversation.extractionStatus !== filter
      ) {
        return false;
      }
      if (!query) return true;
      const clientText = conversation.client
        ? [conversation.client.name, conversation.client.company, conversation.client.email, conversation.client.phone]
            .filter(Boolean)
            .join(' ')
        : '';
      return (
        conversation.name.toLowerCase().includes(query) ||
        conversation.conversationId.toLowerCase().includes(query) ||
        clientText.toLowerCase().includes(query)
      );
    });
  }, [conversations, filter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    setPage(1);
  }, [search, filter]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const available = job?.stats.available ?? 0;

  if (!session) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="animate-fade-up w-full max-w-md rounded-2xl border border-slate-200/80 bg-white p-8 text-center shadow-panel">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-brand-50 text-brand-600 ring-1 ring-brand-100">
            <MessagesSquare size={24} />
          </div>
          <h2 className="mt-4 text-[20px] font-bold tracking-tight text-slate-900">
            {isAdmin ? 'Sin conexión activa' : 'Sin conexión con Tavus'}
          </h2>
          <p className="mx-auto mt-1.5 max-w-xs text-[13px] leading-relaxed text-slate-500">
            {isAdmin
              ? 'Valida tu API Key y PAL ID para descubrir y visualizar las conversaciones históricas.'
              : 'Un administrador debe conectar Tavus para habilitar el historial de conversaciones.'}
          </p>
          {isAdmin && (
            <button
              type="button"
              onClick={onGoConfig}
              className="mt-5 inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 text-[13px] font-semibold text-white transition hover:bg-brand-700"
            >
              Ir a configuración
              <ArrowRight size={14} />
            </button>
          )}
        </div>
      </div>
    );
  }

  if (!job) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="animate-fade-up w-full max-w-md rounded-2xl border border-slate-200/80 bg-white p-8 text-center shadow-panel">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-brand-50 text-brand-600 ring-1 ring-brand-100">
            <Sparkles size={24} />
          </div>
          <h2 className="mt-4 text-[20px] font-bold tracking-tight text-slate-900">
            {isAdmin ? 'Aun no hay extraccion' : 'Aun no hay conversaciones'}
          </h2>
          <p className="mx-auto mt-1.5 max-w-xs text-[13px] leading-relaxed text-slate-500">
            {isAdmin
              ? 'Inicia el proceso para descubrir todas las conversaciones del PAL y recuperar sus transcripciones.'
              : 'Un administrador debe ejecutar la sincronizacion. Cuando termine, las conversaciones apareceran aqui automaticamente.'}
          </p>
          {isAdmin && (
            <button
              type="button"
              onClick={() => void onStart().catch(() => undefined)}
              disabled={starting}
              className="mt-5 inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 text-[13px] font-semibold text-white transition hover:bg-brand-700 disabled:opacity-60"
            >
              {starting ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
              Iniciar sincronizacion
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="animate-fade-up space-y-4">
      <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-panel">
        <div className="flex flex-col gap-3 border-b border-slate-100 px-4 py-4 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <h2 className="text-[16px] font-bold tracking-tight text-slate-900">Listado de conversaciones</h2>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-500">
                {filtered.length}
              </span>
              {job.running && (
                <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-[10.5px] font-semibold text-brand-700 ring-1 ring-brand-100">
                  <span className="h-1 w-1 animate-soft-pulse rounded-full bg-brand-500" />
                  Actualizando
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={onRefresh}
              className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 text-slate-400 transition hover:bg-slate-50 hover:text-slate-700"
              title="Actualizar listado"
            >
              <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
            </button>
          </div>

          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
            <div className="relative w-full lg:max-w-xs">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Buscar por nombre, ID o cliente..."
                className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50/60 pl-9 pr-3 text-[13px] text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-brand-300 focus:bg-white focus:ring-2 focus:ring-brand-100"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <SlidersHorizontal size={13} className="mr-1 hidden shrink-0 text-slate-400 sm:block" />
              {FILTERS.map((item) => {
                const count = counts[item.id] ?? 0;
                const active = filter === item.id;
                if (!count && item.id !== 'all') return null;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setFilter(item.id)}
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-[12px] font-semibold transition ${
                      active
                        ? 'bg-slate-900 text-white shadow-sm'
                        : 'border border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-slate-700'
                    }`}
                  >
                    {item.label}
                    <span className={active ? 'text-slate-300' : 'text-slate-400'}>{count}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Tabla escritorio */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[1120px] border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/50 text-[11px] font-bold uppercase tracking-[0.08em] text-slate-400">
                <th className="px-5 py-2.5">Conversacion</th>
                <th className="px-3 py-2.5">Cliente</th>
                <th className="px-3 py-2.5">Fecha</th>
                <th className="px-3 py-2.5">Estado Tavus</th>
                <th className="px-3 py-2.5">Extraccion</th>
                <th className="px-3 py-2.5 text-center">Turnos</th>
                <th className="px-3 py-2.5">Duracion</th>
                <th className="px-4 py-2.5 text-right">Accion</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pageItems.map((conversation) => (
                <tr
                  key={conversation.conversationId}
                  onClick={() => onOpen(conversation.conversationId)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      onOpen(conversation.conversationId);
                    }
                  }}
                  tabIndex={0}
                  className="group cursor-pointer transition hover:bg-slate-50/70 focus:bg-slate-50/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-300"
                >
                  <td className="max-w-[300px] px-5 py-3.5">
                    <div className="flex items-center gap-2.5">
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-slate-50 text-slate-400 ring-1 ring-slate-100 transition group-hover:bg-brand-50 group-hover:text-brand-500 group-hover:ring-brand-100">
                        <MessagesSquare size={13} />
                      </span>
                      <div className="min-w-0">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate text-[13px] font-semibold text-slate-800">{conversation.name}</span>
                          {conversation.perception.status === 'available' && (
                            <Brain size={11} className="shrink-0 text-violet-500" aria-label="Percepcion disponible" />
                          )}
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[11px] text-slate-400">
                          {conversation.conversationId}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="max-w-[210px] px-3 py-3.5">
                    {conversation.client ? (
                      <div className="min-w-0">
                        <div className="truncate text-[12.5px] font-semibold text-slate-700">
                          {conversation.client.name || conversation.client.company || 'Cliente registrado'}
                        </div>
                        <div className="truncate text-[11px] text-slate-400">
                          {[conversation.client.company, conversation.client.email]
                            .filter(Boolean)
                            .join(' · ') || conversation.client.source}
                        </div>
                      </div>
                    ) : (
                      <span className="text-[11px] text-slate-300">—</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3.5 text-[12px] text-slate-500">
                    {formatDate(conversation.createdAt)}
                  </td>
                  <td className="px-3 py-3.5">
                    <TavusStatusBadge status={conversation.status} size="md" />
                  </td>
                  <td className="px-3 py-3.5">
                    <ExtractionBadge status={conversation.extractionStatus} size="md" />
                  </td>
                  <td className="px-3 py-3.5 text-center text-[12.5px] font-semibold text-slate-600">
                    {conversation.turnsCount}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3.5 text-[12px] text-slate-500">
                    {formatDuration(conversation.durationSeconds)}
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    <span className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-semibold text-slate-500 transition group-hover:bg-white group-hover:text-brand-700 group-hover:ring-1 group-hover:ring-slate-200">
                      {conversation.hasTranscript ? 'Detalles' : 'Ver detalle'}
                      <ChevronRight size={11} />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Lista movil */}
        <div className="divide-y divide-slate-100 md:hidden">
          {pageItems.map((conversation) => (
            <button
              key={conversation.conversationId}
              type="button"
              onClick={() => onOpen(conversation.conversationId)}
              className="flex w-full flex-col gap-2 px-4 py-3.5 text-left transition active:bg-slate-50"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-semibold text-slate-800">{conversation.name}</div>
                  <div className="mt-0.5 flex items-center gap-1.5">
                    <span className="truncate font-mono text-[11px] text-slate-400">
                      {conversation.conversationId}
                    </span>
                    {conversation.perception.status === 'available' && (
                      <Brain size={10} className="shrink-0 text-violet-500" aria-label="Percepcion disponible" />
                    )}
                  </div>
                  {conversation.client && (
                    <div className="mt-0.5 truncate text-[11px] font-medium text-emerald-600">
                      {conversation.client.name || conversation.client.company || 'Cliente registrado'}
                      {conversation.client.company && conversation.client.name
                        ? ` · ${conversation.client.company}`
                        : ''}
                    </div>
                  )}
                </div>
                <ExtractionBadge status={conversation.extractionStatus} size="md" />
              </div>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-400">
                <span>{formatDate(conversation.createdAt)}</span>
                <span>·</span>
                <TavusStatusBadge status={conversation.status} size="md" />
                <span>·</span>
                <span>{conversation.turnsCount} turnos</span>
                {conversation.durationSeconds !== null && <span>· {formatDuration(conversation.durationSeconds)}</span>}
              </div>
            </button>
          ))}
        </div>

        {pageItems.length === 0 && (
          <div className="flex flex-col items-center justify-center gap-2 px-5 py-14 text-center">
            {job.running && conversations.length === 0 ? (
              <>
                <Loader2 size={20} className="animate-spin text-brand-400" />
                <p className="text-[12.5px] font-medium text-slate-500">Procesando conversaciones...</p>
                <p className="text-[11px] text-slate-400">El listado aparecera a medida que avance la extraccion.</p>
              </>
            ) : (
              <>
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-slate-50 text-slate-300 ring-1 ring-slate-100">
                  <Inbox size={20} />
                </span>
                <p className="text-[12.5px] font-medium text-slate-500">
                  {search || filter !== 'all'
                    ? 'Ningun resultado coincide con el filtro.'
                    : 'No se encontraron conversaciones para este PAL.'}
                </p>
                <p className="text-[11px] text-slate-400">
                  {search || filter !== 'all'
                    ? 'Prueba con otro termino o cambia el filtro de estado.'
                    : 'Verifica que el PAL ID sea correcto y que la cuenta tenga conversaciones.'}
                </p>
              </>
            )}
          </div>
        )}

        {filtered.length > PAGE_SIZE && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 sm:px-5">
            <div className="text-[11.5px] text-slate-400">
              Mostrando {(safePage - 1) * PAGE_SIZE + 1}-{Math.min(safePage * PAGE_SIZE, filtered.length)} de{' '}
              {filtered.length}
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
        )}
      </section>

      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <Download size={11} />
          Exporta todas las transcripciones desde la barra superior (Excel / CSV).
        </span>
        {available > 0 && (
          <span>
            {available} transcripcion{available === 1 ? '' : 'es'} disponible{available === 1 ? '' : 's'} para
            exportar
          </span>
        )}
      </div>
    </div>
  );
}
