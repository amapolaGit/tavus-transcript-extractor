import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronRight,
  Clock3,
  FileQuestion,
  FileText,
  Layers3,
  Loader2,
  MessagesSquare,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type { ConversationSummary, JobStatus, SessionInfo } from '../types';
import { formatDate, formatElapsed } from '../lib/format';
import { StatCard } from './StatCard';
import { ExtractionBadge, TavusStatusBadge } from './Badge';

interface DashboardProps {
  session: SessionInfo | null;
  job: JobStatus | null;
  conversations: ConversationSummary[];
  refreshing: boolean;
  starting: boolean;
  retrying: boolean;
  isAdmin: boolean;
  onStart: () => Promise<void>;
  onRetry: () => Promise<void>;
  onRefresh: () => void;
  onOpenConversation: (id: string) => void;
  onViewAll: () => void;
  onGoConfig: () => void;
}

const PHASE_META = {
  discovering: {
    label: 'Descubriendo historial',
    description: 'Recorriendo todas las paginas de conversaciones de la cuenta.',
    badge: 'bg-sky-50 text-sky-700 ring-sky-200',
    dot: 'bg-sky-500',
  },
  extracting: {
    label: 'Sincronizando transcripciones',
    description: 'Consultando solo las conversaciones nuevas o actualizadas; las que ya estan al dia se omiten.',
    badge: 'bg-brand-50 text-brand-700 ring-brand-200',
    dot: 'bg-brand-500',
  },
  completed: {
    label: 'Proceso completado',
    description: 'La extraccion finalizo. Puedes revisar y exportar los resultados.',
    badge: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    dot: 'bg-emerald-500',
  },
  failed: {
    label: 'Proceso detenido',
    description: 'La extraccion no pudo finalizar. Revisa el detalle del error.',
    badge: 'bg-rose-50 text-rose-700 ring-rose-200',
    dot: 'bg-rose-500',
  },
} as const;

const numberFormat = new Intl.NumberFormat('es-ES');

export function Dashboard({
  session,
  job,
  conversations,
  refreshing,
  starting,
  retrying,
  isAdmin,
  onStart,
  onRetry,
  onRefresh,
  onOpenConversation,
  onViewAll,
  onGoConfig,
}: DashboardProps) {
  if (!session) {
    return (
      <OnboardingCard
        icon={MessagesSquare}
        title={isAdmin ? 'Conecta tu cuenta de Tavus' : 'Esperando conexion con Tavus'}
        description={
          isAdmin
            ? 'Valida tu API Key y el PAL ID para habilitar el panel de extraccion.'
            : 'Un administrador debe conectar Tavus con las credenciales del servidor. Cuando lo haga, veras aqui las conversaciones.'
        }
        actionLabel={isAdmin ? 'Ir a configuracion' : 'Ver estado'}
        onAction={onGoConfig}
      />
    );
  }

  if (!job) {
    return (
      <div className="animate-fade-up space-y-5">
        <section className="relative overflow-hidden rounded-2xl border border-brand-200/60 bg-gradient-to-br from-white via-white to-brand-50/60 p-6 shadow-panel sm:p-8">
          <div className="bg-grid-faint pointer-events-none absolute inset-0 opacity-60" />
          <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-brand-200/40 blur-3xl" />
          <div className="relative max-w-xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-100/80 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-brand-700 ring-1 ring-brand-200/60">
              <Sparkles size={11} />
              Listo para comenzar
            </span>
            <h2 className="mt-3 text-[24px] font-extrabold leading-tight tracking-tight text-slate-900 sm:text-[28px]">
              {isAdmin
                ? `Sincroniza el historial completo de ${session.pal.palName}`
                : `Historial de ${session.pal.palName}`}
            </h2>
            <p className="mt-2 max-w-lg text-[12.5px] leading-relaxed text-slate-500">
              {isAdmin
                ? 'Se recorreran todas las conversaciones de la cuenta, se filtraran por PAL y se guardara en MySQL solo lo nuevo o actualizado. El proceso corre en el backend y puedes seguir el progreso en vivo.'
                : 'Aun no hay conversaciones sincronizadas. Un administrador gestiona la sincronizacion; cuando termine, apareceran aqui automaticamente.'}
            </p>
            <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
              {isAdmin ? (
                <>
                  <button
                    type="button"
                    onClick={() => void onStart().catch(() => undefined)}
                    disabled={starting}
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-brand-600 px-5 text-[13px] font-semibold text-white shadow-lg shadow-brand-900/15 transition hover:bg-brand-700 disabled:opacity-60"
                  >
                    {starting ? <Loader2 size={16} className="animate-spin" /> : <Play size={15} />}
                    Iniciar sincronizacion
                    {!starting && <ArrowRight size={15} />}
                  </button>
                  <button
                    type="button"
                    onClick={onGoConfig}
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-[12px] font-semibold text-slate-600 transition hover:bg-slate-50"
                  >
                    Ajustar concurrencia
                  </button>
                </>
              ) : (
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-3 text-[11px] text-slate-500">
                  <CheckCircle2 size={14} className="shrink-0 text-emerald-500" />
                  Modo consulta: la sincronizacion la gestiona un administrador.
                </div>
              )}
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10.5px] text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 size={11} className="text-emerald-500" />
                API validada
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Layers3 size={11} />
                {session.account.totalConversations !== null
                  ? `${numberFormat.format(session.account.totalConversations)} conversaciones en la cuenta`
                  : 'Conteo total no informado'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock3 size={11} />
                Sin limite de antiguedad
              </span>
            </div>
          </div>
        </section>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          <StatCard icon={MessagesSquare} label="Conversaciones" value="—" hint="Aun sin extraer" tone="slate" />
          <StatCard icon={CheckCircle2} label="Procesadas" value="—" hint="Pendiente de inicio" tone="slate" />
          <StatCard icon={FileText} label="Transcripciones" value="—" hint="Listas para exportar" tone="slate" />
          <StatCard icon={FileQuestion} label="Sin transcripcion" value="—" hint="Se mostrara al procesar" tone="slate" />
          <StatCard icon={AlertTriangle} label="Errores" value="—" hint="Reintento disponible" tone="slate" />
        </div>
      </div>
    );
  }

  const { stats } = job;
  const phase = PHASE_META[job.phase];
  const errors = conversations.filter((conversation) => conversation.extractionStatus === 'error');
  const recent = conversations.slice(0, 5);

  return (
    <div className="animate-fade-up space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatCard
          icon={MessagesSquare}
          label="Conversaciones"
          value={numberFormat.format(stats.total)}
          hint={`${numberFormat.format(stats.pagesScanned)} paginas recorridas`}
          tone="brand"
          highlight
        />
        <StatCard
          icon={CheckCircle2}
          label="Procesadas"
          value={numberFormat.format(stats.processed)}
          hint={`${stats.percent}% del total`}
          tone="sky"
        />
        <StatCard
          icon={FileText}
          label="Transcripciones"
          value={numberFormat.format(stats.available)}
          hint="Disponibles para exportar"
          tone="emerald"
        />
        <StatCard
          icon={FileQuestion}
          label="Sin transcripcion"
          value={numberFormat.format(stats.withoutTranscript)}
          hint={
            stats.active > 0
              ? `${numberFormat.format(stats.active)} ${stats.active === 1 ? 'activa' : 'activas'} sin cierre`
              : 'Conversaciones finalizadas'
          }
          tone="amber"
        />
        <StatCard
          icon={AlertTriangle}
          label="Errores"
          value={numberFormat.format(stats.errors)}
          hint={stats.errors > 0 ? 'Puedes reintentar' : 'Sin fallos'}
          tone="rose"
        />
      </div>

      <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-panel">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-brand-100">
              <Layers3 size={16} />
            </span>
            <div>
              <h2 className="text-[14px] font-bold tracking-tight text-slate-900">Progreso de la extraccion</h2>
              <p className="text-[10.5px] text-slate-400">{phase.description}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold ring-1 ring-inset ${phase.badge}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${phase.dot} ${job.running ? 'animate-soft-pulse' : ''}`} />
              {phase.label}
            </span>
            <button
              type="button"
              onClick={onRefresh}
              className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 text-slate-400 transition hover:bg-slate-50 hover:text-slate-700"
              title="Actualizar estado"
            >
              <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        <div className="p-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              {job.phase === 'discovering' ? (
                <div className="flex items-center gap-2.5">
                  <span className="text-[31px] font-extrabold leading-none tracking-tight text-slate-900">
                    Descubriendo
                  </span>
                  <Loader2 size={19} className="mb-1 animate-spin text-brand-500" />
                </div>
              ) : (
                <div className="flex items-baseline gap-1">
                  <span
                    className={`text-[34px] font-extrabold leading-none tracking-tight ${
                      job.phase === 'failed' ? 'text-rose-600' : 'text-slate-900'
                    }`}
                  >
                    {stats.percent}%
                  </span>
                  <span className="text-[12px] font-medium text-slate-400">completado</span>
                </div>
              )}
              <p className="mt-1.5 text-[11px] text-slate-500">
                {job.phase === 'discovering'
                  ? `Pagina ${stats.pagesScanned} · ${numberFormat.format(stats.conversationsScanned)} conversaciones escaneadas`
                  : `${numberFormat.format(stats.processed)} de ${numberFormat.format(stats.total)} conversaciones procesadas`}
              </p>
            </div>
            <div className="text-right text-[10.5px] text-slate-400">
              <div>Inicio: {formatDate(job.startedAt)}</div>
              <div className="mt-0.5">Actividad: {formatDate(job.lastActivityAt)}</div>
            </div>
          </div>

          <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-slate-100 ring-1 ring-inset ring-slate-200/50">
            {job.phase === 'discovering' ? (
              <div className="h-full w-1/3 animate-pulse rounded-full bg-gradient-to-r from-sky-400 to-brand-500" />
            ) : (
              <div
                className={`h-full rounded-full transition-[width] duration-500 ease-out ${
                  job.phase === 'failed'
                    ? 'bg-gradient-to-r from-rose-400 to-rose-600'
                    : 'bg-gradient-to-r from-brand-500 via-brand-600 to-emerald-500'
                }`}
                style={{ width: `${Math.max(stats.percent, stats.total > 0 ? 2 : 0)}%` }}
              />
            )}
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2.5 lg:grid-cols-3 xl:grid-cols-6">
            <ProgressMeta label="Pendientes" value={numberFormat.format(stats.pending)} />
            <ProgressMeta label="Nuevas" value={numberFormat.format(stats.newConversations)} />
            <ProgressMeta label="Actualizadas" value={numberFormat.format(stats.updatedConversations)} />
            <ProgressMeta label="Ya al dia" value={numberFormat.format(stats.skipped)} />
            <ProgressMeta
              label="Escaneadas en la cuenta"
              value={numberFormat.format(stats.conversationsScanned)}
            />
            <ProgressMeta
              label="Concurrencia"
              value={`${job.concurrency} solicitud${job.concurrency === 1 ? '' : 'es'}`}
            />
          </div>

          {stats.truncated && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11px] leading-relaxed text-amber-800">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              Se alcanzo el tope de paginas configurado (MAX_PAGES). Es posible que existan conversaciones mas
              antiguas sin descubrir.
            </div>
          )}

          {job.error && (
            <div className="mt-4 flex flex-col gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 sm:flex-row sm:items-center">
              <div className="flex flex-1 items-start gap-2.5">
                <AlertTriangle size={15} className="mt-0.5 shrink-0 text-rose-500" />
                <div>
                  <div className="text-[11.5px] font-semibold text-rose-800">La extraccion se detuvo</div>
                  <p className="mt-0.5 text-[10.5px] leading-relaxed text-rose-700/80">{job.error}</p>
                </div>
              </div>
              {isAdmin && !job.running && (
                <button
                  type="button"
                  onClick={() => void onStart().catch(() => undefined)}
                  disabled={starting}
                  className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-3 text-[10.5px] font-semibold text-white transition hover:bg-rose-700 disabled:opacity-60"
                >
                  {starting ? <Loader2 size={12} className="animate-spin" /> : <RotateCcw size={12} />}
                  Reiniciar extraccion
                </button>
              )}
            </div>
          )}

          {job.phase === 'completed' && stats.errors === 0 && (
            <div className="mt-4 flex flex-col gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 sm:flex-row sm:items-center">
              <div className="flex flex-1 items-center gap-2.5">
                <CheckCircle2 size={16} className="shrink-0 text-emerald-600" />
                <p className="text-[11px] leading-relaxed text-emerald-800">
                  Sincronizacion finalizada. {numberFormat.format(stats.available)} transcripciones listas para
                  revisar y exportar.
                </p>
              </div>
              <button
                type="button"
                onClick={onViewAll}
                className="inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-lg bg-white px-3 text-[10.5px] font-semibold text-emerald-700 ring-1 ring-emerald-200 transition hover:bg-emerald-100/50"
              >
                Ver conversaciones
                <ChevronRight size={12} />
              </button>
            </div>
          )}
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-panel">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <h2 className="text-[13px] font-bold text-slate-900">Conversaciones recientes</h2>
              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[9.5px] font-bold text-slate-500">
                {numberFormat.format(conversations.length)}
              </span>
            </div>
            <button
              type="button"
              onClick={onViewAll}
              className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-brand-600 transition hover:text-brand-800"
            >
              Ver todas
              <ArrowUpRight size={12} />
            </button>
          </div>

          {recent.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 px-5 py-10 text-center">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-slate-50 text-slate-300 ring-1 ring-slate-100">
                <MessagesSquare size={18} />
              </span>
              <p className="text-[11.5px] font-medium text-slate-500">
                {job.running ? 'Aun no hay conversaciones procesadas.' : 'No se encontraron conversaciones para este PAL.'}
              </p>
              <p className="text-[10px] text-slate-400">El listado se actualiza automaticamente durante la extraccion.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {recent.map((conversation) => (
                <button
                  key={conversation.conversationId}
                  type="button"
                  onClick={() => onOpenConversation(conversation.conversationId)}
                  className="group flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-slate-50/80 sm:px-5"
                >
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-slate-50 text-slate-400 ring-1 ring-slate-100">
                    <MessagesSquare size={14} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[11.5px] font-semibold text-slate-800">{conversation.name}</span>
                      <TavusStatusBadge status={conversation.status} />
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-[9.5px] text-slate-400">
                      <span className="font-mono">{conversation.conversationId}</span>
                      <span>·</span>
                      <span>{formatDate(conversation.createdAt)}</span>
                    </div>
                  </div>
                  <div className="hidden shrink-0 flex-col items-end gap-1 sm:flex">
                    <ExtractionBadge status={conversation.extractionStatus} />
                    <span className="text-[9.5px] text-slate-400">
                      {conversation.turnsCount} turnos
                      {conversation.durationSeconds !== null && ` · ${formatElapsed(conversation.durationSeconds)}`}
                    </span>
                  </div>
                  <ChevronRight size={14} className="shrink-0 text-slate-300 transition group-hover:text-slate-500" />
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-panel">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <h2 className="text-[13px] font-bold text-slate-900">Conversaciones con error</h2>
              {stats.errors > 0 && (
                <span className="rounded-md bg-rose-50 px-1.5 py-0.5 text-[9.5px] font-bold text-rose-600 ring-1 ring-rose-100">
                  {stats.errors}
                </span>
              )}
            </div>
            {isAdmin && stats.errors > 0 && (
              <button
                type="button"
                onClick={() => void onRetry().catch(() => undefined)}
                disabled={retrying || job.running}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-semibold text-slate-600 transition hover:border-brand-200 hover:bg-brand-50 hover:text-brand-700 disabled:opacity-50"
              >
                {retrying ? <Loader2 size={11} className="animate-spin" /> : <RefreshCw size={11} />}
                Reintentar fallidas
              </button>
            )}
          </div>

          {errors.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 px-5 py-10 text-center">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 text-emerald-500 ring-1 ring-emerald-100">
                <CheckCircle2 size={18} />
              </span>
              <p className="text-[11.5px] font-medium text-slate-600">Sin errores por ahora</p>
              <p className="max-w-[240px] text-[10px] leading-relaxed text-slate-400">
                Los fallos individuales no detienen el proceso. Si aparecen, podras reintentarlos sin duplicar
                conversaciones.
              </p>
            </div>
          ) : (
            <div className="max-h-[280px] divide-y divide-slate-100 overflow-y-auto">
              {errors.slice(0, 6).map((conversation) => (
                <button
                  key={conversation.conversationId}
                  type="button"
                  onClick={() => onOpenConversation(conversation.conversationId)}
                  className="flex w-full items-start gap-2.5 px-4 py-3 text-left transition hover:bg-rose-50/40 sm:px-5"
                >
                  <span className="mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[11px] font-semibold text-slate-800">{conversation.name}</div>
                    <div className="mt-0.5 truncate font-mono text-[9.5px] text-slate-400">
                      {conversation.conversationId}
                    </div>
                    <p className="mt-1 line-clamp-2 text-[10px] leading-relaxed text-rose-700/80">
                      {conversation.error ?? 'Error desconocido.'}
                    </p>
                  </div>
                </button>
              ))}
              {errors.length > 6 && (
                <div className="px-5 py-2.5 text-[10px] text-slate-400">
                  y {numberFormat.format(errors.length - 6)} mas. Revisa el listado completo.
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function ProgressMeta({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-100 bg-slate-50/50 px-3 py-2">
      <div className="text-[9px] font-bold uppercase tracking-[0.1em] text-slate-400">{label}</div>
      <div className="mt-0.5 text-[12px] font-bold text-slate-700">{value}</div>
    </div>
  );
}

function OnboardingCard({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon: typeof MessagesSquare;
  title: string;
  description: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <div className="animate-fade-up w-full max-w-md rounded-2xl border border-slate-200/80 bg-white p-8 text-center shadow-panel">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-brand-50 text-brand-600 ring-1 ring-brand-100">
          <Icon size={24} />
        </div>
        <h2 className="mt-4 text-[18px] font-bold tracking-tight text-slate-900">{title}</h2>
        <p className="mx-auto mt-1.5 max-w-xs text-[12px] leading-relaxed text-slate-500">{description}</p>
        <button
          type="button"
          onClick={onAction}
          className="mt-5 inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 text-[12px] font-semibold text-white transition hover:bg-brand-700"
        >
          {actionLabel}
          <ArrowRight size={14} />
        </button>
      </div>
    </div>
  );
}

