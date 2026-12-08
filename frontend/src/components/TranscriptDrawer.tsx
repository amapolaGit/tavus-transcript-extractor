import { useEffect, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  Brain,
  Building2,
  Calendar,
  Check,
  Clock3,
  Copy,
  Download,
  ExternalLink,
  FileQuestion,
  FileText,
  Languages,
  Loader2,
  Mail,
  MessagesSquare,
  Phone,
  RefreshCw,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react';
import { downloadTxt, fetchConversation, translatePerception } from '../api';
import type {
  ClientRecord,
  ConversationDetail,
  PerceptionData,
  TranscriptTurn,
} from '../types';
import {
  absoluteTimestamp,
  buildPlainText,
  formatDate,
  formatDuration,
  roleAccent,
  turnTimestamp,
} from '../lib/format';
import { ExtractionBadge, TavusStatusBadge } from './Badge';
import { ClientStatusBadge } from './ClientStatusBadge';

interface TranscriptDrawerProps {
  conversationId: string | null;
  onClose: () => void;
  notify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

export function TranscriptDrawer({ conversationId, onClose, notify }: TranscriptDrawerProps) {
  const [detail, setDetail] = useState<ConversationDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [activeTab, setActiveTab] = useState<'transcript' | 'perception' | 'client'>('transcript');

  useEffect(() => {
    setActiveTab('transcript');
  }, [conversationId]);

  useEffect(() => {
    if (!conversationId) {
      setDetail(null);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setDetail(null);
    setCopied(false);

    fetchConversation(conversationId)
      .then((result) => {
        if (cancelled) return;
        const normalized: ConversationDetail = {
          ...result,
          perception: result.perception
            ? {
                ...result.perception,
                translation: result.perception.translation ?? null,
              }
            : {
                status: 'absent',
                analysis: null,
                reason: null,
                timestamp: null,
                translation: null,
              },
        };
        setDetail(normalized);
        if (normalized.turns.length === 0) {
          if (normalized.perception.status === 'available') setActiveTab('perception');
          else if (normalized.client) setActiveTab('client');
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'No se pudo cargar la conversacion.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [conversationId, reloadKey]);

  useEffect(() => {
    if (!conversationId) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', handleKey);
    };
  }, [conversationId, onClose]);

  if (!conversationId) return null;

  async function copyAll() {
    if (!detail) return;
    try {
      await navigator.clipboard.writeText(buildPlainText(detail));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
      notify('success', 'Conversacion copiada', 'Transcripcion, cliente y percepcion se copiaron al portapapeles.');
    } catch {
      notify('error', 'No se pudo copiar', 'El navegador bloqueo el acceso al portapapeles.');
    }
  }

  async function copyId() {
    if (!detail) return;
    try {
      await navigator.clipboard.writeText(detail.conversationId);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1600);
    } catch {
      notify('error', 'No se pudo copiar el ID');
    }
  }

  async function handleDownload() {
    if (!detail) return;
    setDownloading(true);
    try {
      await downloadTxt(detail.conversationId);
      notify('success', 'TXT descargado', 'La transcripcion individual se descargo correctamente.');
    } catch (err) {
      notify('error', 'No se pudo descargar', err instanceof Error ? err.message : undefined);
    } finally {
      setDownloading(false);
    }
  }

  function handlePerceptionUpdate(targetConversationId: string, perception: PerceptionData): void {
    setDetail((current) =>
      current && current.conversationId === targetConversationId
        ? { ...current, perception }
        : current,
    );
  }

  return (
    <div className="fixed inset-0 z-[60]">
      <div className="animate-fade-in absolute inset-0 bg-slate-950/45 backdrop-blur-[2px]" onClick={onClose} />

      <div className="animate-slide-in-right absolute inset-y-0 right-0 flex w-full max-w-2xl flex-col bg-canvas shadow-float">
        <div className="flex-none border-b border-slate-200/80 bg-white px-4 pb-3.5 pt-4 sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {detail && <ExtractionBadge status={detail.extractionStatus} />}
              {detail && <TavusStatusBadge status={detail.status} />}
              <span className="font-mono text-[9.5px] uppercase tracking-wider text-slate-400">
                Visor de conversacion
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 text-slate-400 transition hover:bg-slate-50 hover:text-slate-700"
              aria-label="Cerrar visor"
            >
              <X size={16} />
            </button>
          </div>

          {loading && (
            <div className="mt-3 space-y-2">
              <div className="skeleton h-5 w-3/4 rounded-md" />
              <div className="skeleton h-3 w-1/2 rounded-md" />
            </div>
          )}

          {detail && (
            <>
              <h2 className="mt-3 text-[18px] font-bold leading-tight tracking-tight text-slate-900 sm:text-[20px]">
                {detail.name}
              </h2>
              <div className="mt-1 flex items-center gap-1.5">
                <code className="truncate font-mono text-[10px] text-slate-400">{detail.conversationId}</code>
                <button
                  type="button"
                  onClick={copyId}
                  className="grid h-5 w-5 place-items-center rounded text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                  aria-label="Copiar conversation ID"
                >
                  {copiedId ? <Check size={10} className="text-emerald-500" /> : <Copy size={10} />}
                </button>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[10.5px] text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar size={12} className="text-slate-400" />
                  {formatDate(detail.createdAt)}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock3 size={12} className="text-slate-400" />
                  {formatDuration(detail.durationSeconds)}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MessagesSquare size={12} className="text-slate-400" />
                  {detail.turns.length} turnos
                </span>
                {detail.attempts > 1 && (
                  <span className="inline-flex items-center gap-1.5 text-slate-400">
                    <RefreshCw size={11} />
                    {detail.attempts} intentos
                  </span>
                )}
              </div>

              {detail.participants.length > 0 && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  {detail.participants.map((role) => {
                    const accent = roleAccent(role);
                    return (
                      <span
                        key={role}
                        className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50/60 px-2 py-0.5 text-[9.5px] font-semibold text-slate-600"
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${accent.avatar.split(' ')[0]}`} />
                        {accent.name}
                      </span>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        {detail && !loading && (
          <div className="flex-none border-b border-slate-200/80 bg-white px-3 py-2 sm:px-6">
            <div className="flex gap-1 overflow-x-auto rounded-xl bg-slate-100/80 p-1">
              <DrawerTab
                icon={MessagesSquare}
                label="Transcripcion"
                count={detail.turns.length}
                active={activeTab === 'transcript'}
                onClick={() => setActiveTab('transcript')}
              />
              <DrawerTab
                icon={Brain}
                label="Percepcion"
                active={activeTab === 'perception'}
                onClick={() => setActiveTab('perception')}
                dot={
                  detail.perception.status === 'available'
                    ? 'bg-emerald-500'
                    : detail.perception.status === 'unavailable'
                      ? 'bg-amber-500'
                      : 'bg-slate-300'
                }
              />
              <DrawerTab
                icon={UserRound}
                label="Cliente"
                active={activeTab === 'client'}
                onClick={() => setActiveTab('client')}
                dot={detail.client ? 'bg-emerald-500' : 'bg-slate-300'}
              />
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          {loading && (
            <div className="space-y-4">
              {[0, 1, 2, 3].map((index) => (
                <div key={index} className={`flex gap-3 ${index % 2 === 1 ? 'flex-row-reverse' : ''}`}>
                  <div className="skeleton h-7 w-7 shrink-0 rounded-lg" />
                  <div className="w-2/3 space-y-2">
                    <div className="skeleton h-2.5 w-20 rounded" />
                    <div className="skeleton h-16 w-full rounded-xl" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {error && !loading && (
            <div className="mx-auto mt-10 max-w-sm rounded-2xl border border-rose-200 bg-white p-6 text-center">
              <span className="mx-auto grid h-11 w-11 place-items-center rounded-xl bg-rose-50 text-rose-500">
                <AlertTriangle size={20} />
              </span>
              <h3 className="mt-3 text-[14px] font-bold text-slate-900">No se pudo cargar el detalle</h3>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{error}</p>
              <button
                type="button"
                onClick={() => setReloadKey((value) => value + 1)}
                className="mt-4 inline-flex h-9 items-center gap-2 rounded-lg bg-slate-900 px-3.5 text-[11px] font-semibold text-white transition hover:bg-slate-800"
              >
                <RefreshCw size={12} />
                Reintentar
              </button>
            </div>
          )}

          {detail && !loading && activeTab === 'transcript' && (
            <>
              {detail.turns.length === 0 && <EmptyTranscript detail={detail} />}

              {detail.turns.length > 0 && (
                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-[9.5px] font-bold uppercase tracking-[0.12em] text-slate-400">
                    <span className="h-px flex-1 bg-slate-200" />
                    Transcripcion cronologica
                    <span className="h-px flex-1 bg-slate-200" />
                  </div>

                  {detail.turns.map((turn, index) => (
                    <TranscriptBubble key={index} turn={turn} />
                  ))}

                  <div className="flex items-center gap-2 pt-3 text-[9.5px] text-slate-400">
                    <span className="h-px flex-1 bg-slate-200" />
                    Fin de la transcripcion
                    <span className="h-px flex-1 bg-slate-200" />
                  </div>
                </div>
              )}
            </>
          )}

          {detail && !loading && activeTab === 'perception' && (
            <PerceptionPanel
              conversationId={conversationId}
              perception={detail.perception}
              notify={notify}
              onTranslated={(perception) =>
                handlePerceptionUpdate(conversationId, perception)
              }
            />
          )}

          {detail && !loading && activeTab === 'client' && (
            detail.client ? (
              <ClientInfoCard client={detail.client} />
            ) : (
              <div className="mx-auto mt-10 max-w-sm rounded-2xl border border-dashed border-slate-200 bg-white p-6 text-center">
                <span className="mx-auto grid h-11 w-11 place-items-center rounded-xl bg-slate-50 text-slate-400 ring-1 ring-slate-100">
                  <UserRound size={20} />
                </span>
                <h3 className="mt-3 text-[13px] font-bold text-slate-900">Sin datos de cliente</h3>
                <p className="mt-1 text-[10.5px] leading-relaxed text-slate-500">
                  No hay una fila con este <span className="font-mono text-[9.5px]">ID conversacion</span> en
                  las pestanas Enviados o Leads.
                </p>
              </div>
            )
          )}
        </div>

        {detail && activeTab === 'transcript' && (
          <div className="flex-none border-t border-slate-200/80 bg-white px-4 py-3 sm:px-6">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[9.5px] leading-relaxed text-slate-400">
                {detail.turns.length > 0
                  ? 'TXT con transcripcion, datos del cliente y analisis de percepcion.'
                  : 'No hay transcripcion disponible para descargar.'}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={copyAll}
                  disabled={detail.turns.length === 0}
                  className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-40 sm:flex-none"
                >
                  {copied ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
                  {copied ? 'Copiado' : 'Copiar todo'}
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  disabled={detail.turns.length === 0 || downloading}
                  className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 text-[11px] font-semibold text-white transition hover:bg-slate-800 disabled:opacity-40 sm:flex-none"
                >
                  {downloading ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
                  Descargar TXT
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function DrawerTab({
  icon: Icon,
  label,
  active,
  onClick,
  count,
  dot,
}: {
  icon: typeof MessagesSquare;
  label: string;
  active: boolean;
  onClick: () => void;
  count?: number;
  dot?: string;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`flex min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[10.5px] font-semibold transition ${
        active
          ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200/70'
          : 'text-slate-500 hover:bg-white/50 hover:text-slate-700'
      }`}
    >
      <Icon size={12} />
      {label}
      {typeof count === 'number' && (
        <span
          className={`rounded-full px-1.5 py-0.5 text-[8.5px] font-bold ${
            active ? 'bg-slate-100 text-slate-500' : 'bg-slate-200/70 text-slate-500'
          }`}
        >
          {count}
        </span>
      )}
      {dot && <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />}
    </button>
  );
}

const PERCEPTION_META = {
  available: {
    label: 'Disponible',
    badge: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    icon: 'bg-emerald-600 text-white',
    panel: 'border-emerald-200/70 from-emerald-50/60',
  },
  unavailable: {
    label: 'No disponible',
    badge: 'bg-amber-50 text-amber-700 ring-amber-200',
    icon: 'bg-amber-500 text-white',
    panel: 'border-amber-200/70 from-amber-50/60',
  },
  absent: {
    label: 'Sin datos',
    badge: 'bg-slate-100 text-slate-600 ring-slate-200',
    icon: 'bg-slate-500 text-white',
    panel: 'border-slate-200/80 from-slate-50/60',
  },
} as const;

function PerceptionPanel({
  conversationId,
  perception,
  notify,
  onTranslated,
}: {
  conversationId: string;
  perception: PerceptionData;
  notify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
  onTranslated: (perception: PerceptionData) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [translationError, setTranslationError] = useState<string | null>(null);
  const [view, setView] = useState<'original' | 'translated'>(
    perception.translation ? 'translated' : 'original',
  );
  const meta = PERCEPTION_META[perception.status];
  const analysis = perception.analysis;
  const translation = perception.translation;
  const canTranslate = perception.status === 'available' && Boolean(analysis);
  const displayedText = view === 'translated' && translation ? translation.text : analysis;

  useEffect(() => {
    if (translation) setView('translated');
  }, [translation?.text]);

  async function copyAnalysis(): Promise<void> {
    if (!displayedText) return;
    try {
      await navigator.clipboard.writeText(displayedText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
      notify('success', 'Analisis copiado', 'El analisis se copio al portapapeles.');
    } catch {
      notify('error', 'No se pudo copiar', 'El navegador bloqueo el acceso al portapapeles.');
    }
  }

  async function handleTranslate(): Promise<void> {
    setTranslating(true);
    setTranslationError(null);
    try {
      const result = await translatePerception(conversationId);
      onTranslated(result.perception);
      setView('translated');
      notify(
        'success',
        'Percepcion traducida',
        'La traduccion se genero con Gemini.',
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo traducir la percepcion.';
      setTranslationError(message);
      notify('error', 'No se pudo traducir', message);
    } finally {
      setTranslating(false);
    }
  }

  return (
    <div className="animate-fade-in space-y-3">
      <div
        className={`overflow-hidden rounded-2xl border bg-gradient-to-br via-white to-white ${meta.panel}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/80 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className={`grid h-9 w-9 place-items-center rounded-xl shadow-sm ${meta.icon}`}>
              <Brain size={17} />
            </span>
            <div>
              <div className="text-[12px] font-bold text-slate-900">Analisis de percepcion</div>
              <div className="text-[9.5px] text-slate-500">
                Generado por Tavus/Raven al finalizar la conversacion
              </div>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[9.5px] font-bold ring-1 ring-inset ${meta.badge}`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
            {meta.label}
          </span>
        </div>

        {canTranslate && (
          <div className="flex flex-col gap-2 border-b border-white/80 bg-white/55 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between">
            {translation ? (
              <>
                <div className="flex items-center gap-1 rounded-lg bg-slate-100/90 p-0.5">
                  <button
                    type="button"
                    onClick={() => setView('translated')}
                    className={`rounded-md px-2.5 py-1 text-[10px] font-semibold transition ${
                      view === 'translated'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    Espanol
                  </button>
                  <button
                    type="button"
                    onClick={() => setView('original')}
                    className={`rounded-md px-2.5 py-1 text-[10px] font-semibold transition ${
                      view === 'original'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    Original
                  </button>
                </div>
                <div className="flex min-w-0 items-center gap-1.5 text-[9px] text-slate-400">
                  <Languages size={10} className="shrink-0" />
                  <span className="truncate">
                    Traduccion automatica · {translation.provider}
                    {translation.model ? ` · ${translation.model}` : ''}
                  </span>
                </div>
              </>
            ) : (
              <>
                <span className="text-[9.5px] text-slate-500">
                  Analisis original de Tavus
                </span>
                <button
                  type="button"
                  onClick={handleTranslate}
                  disabled={translating}
                  className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-brand-200 bg-white px-2.5 text-[10px] font-semibold text-brand-700 shadow-sm transition hover:bg-brand-50 disabled:opacity-60"
                >
                  {translating ? <Loader2 size={11} className="animate-spin" /> : <Languages size={11} />}
                  {translating ? 'Traduciendo...' : 'Traducir al espanol'}
                </button>
              </>
            )}
          </div>
        )}

        {translationError && (
          <div className="flex items-start gap-2 border-b border-rose-100 bg-rose-50/80 px-4 py-2.5 text-[10px] leading-relaxed text-rose-700">
            <AlertTriangle size={12} className="mt-0.5 shrink-0" />
            <span className="flex-1">{translationError}</span>
            <button
              type="button"
              onClick={handleTranslate}
              disabled={translating}
              className="shrink-0 font-semibold underline decoration-rose-300 underline-offset-2"
            >
              Reintentar
            </button>
          </div>
        )}

        {translating && (
          <div className="flex items-center gap-2 border-b border-white/80 bg-brand-50/50 px-4 py-2 text-[10px] text-brand-700">
            <Loader2 size={11} className="animate-spin" />
            Traduciendo con Gemini. Puede tardar unos segundos...
          </div>
        )}

        <div className="px-4 py-4">
          {perception.status === 'available' && displayedText ? (
            <>
              <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[9.5px] text-slate-400">
                {perception.timestamp && (
                  <span className="flex items-center gap-1.5">
                    <Clock3 size={10} />
                    {formatDate(perception.timestamp)}
                  </span>
                )}
                {view === 'translated' && translation && (
                  <span className="flex items-center gap-1.5 text-emerald-600">
                    <Languages size={10} />
                    Traducido el {formatDate(translation.translatedAt)}
                  </span>
                )}
              </div>
              <PerceptionContent text={displayedText} />
            </>
          ) : (
            <div className="py-1">
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white text-slate-400 ring-1 ring-slate-200">
                  {perception.status === 'unavailable' ? (
                    <AlertTriangle size={15} />
                  ) : (
                    <FileQuestion size={15} />
                  )}
                </span>
                <div>
                  <div className="text-[11.5px] font-semibold text-slate-800">
                    {perception.status === 'unavailable'
                      ? 'Tavus no pudo generar el analisis'
                      : 'Esta conversacion no incluye percepcion'}
                  </div>
                  <p className="mt-1 text-[10.5px] leading-relaxed text-slate-500">
                    {perceptionReasonText(perception)}
                  </p>
                  {perception.reason && (
                    <code className="mt-2 inline-block rounded-md bg-white/80 px-2 py-1 font-mono text-[9px] text-slate-400 ring-1 ring-slate-200/70">
                      {perception.reason}
                    </code>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {displayedText && (
          <div className="flex items-center justify-between gap-2 border-t border-white/80 bg-white/60 px-4 py-2.5">
            <span className="text-[9px] leading-relaxed text-slate-400">
              Puede contener informacion sensible generada por el modelo de percepcion.
            </span>
            <button
              type="button"
              onClick={copyAnalysis}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[10px] font-semibold text-slate-600 transition hover:bg-slate-50"
            >
              {copied ? <Check size={11} className="text-emerald-500" /> : <Copy size={11} />}
              {copied
                ? 'Copiado'
                : view === 'translated'
                  ? 'Copiar espanol'
                  : 'Copiar original'}
            </button>
          </div>
        )}
      </div>

      <p className="px-1 text-[9.5px] leading-relaxed text-slate-400">
        La percepcion depende de la configuracion del PAL (Raven), la camara y las observaciones
        disponibles. La traduccion se genera con Gemini; solo se envia el texto de percepcion a la
        API de Google.
      </p>
    </div>
  );
}

function PerceptionContent({ text }: { text: string }) {
  const nodes: ReactNode[] = [];
  let list: string[] = [];
  let key = 0;

  const flushList = () => {
    if (list.length === 0) return;
    nodes.push(
      <ul key={`list-${key}`} className="space-y-1.5 pl-1">
        {list.map((item, index) => (
          <li key={index} className="flex gap-2 text-[11.5px] leading-relaxed text-slate-700">
            <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-brand-400" />
            <span className="transcript-text">{item}</span>
          </li>
        ))}
      </ul>,
    );
    key += 1;
    list = [];
  };

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      continue;
    }

    const bullet = /^[-*•]\s+(.*)$/.exec(line) ?? /^\d+[.)]\s+(.*)$/.exec(line);
    if (bullet) {
      list.push(bullet[1].trim());
      continue;
    }

    flushList();
    nodes.push(
      <p key={`p-${key}`} className="transcript-text text-[11.5px] leading-relaxed text-slate-700">
        {line}
      </p>,
    );
    key += 1;
  }

  flushList();

  return <div className="space-y-2.5">{nodes}</div>;
}

function perceptionReasonText(perception: PerceptionData): string {
  if (perception.status === 'absent') {
    return 'Tavus solo genera este analisis cuando el PAL tiene activa la capa de percepcion (Raven) y existen observaciones de camara o pantalla.';
  }
  switch (perception.reason) {
    case 'no_vision_history':
      return 'No hubo historial visual: la camara estuvo apagada, no se recibieron frames o no se generaron observaciones.';
    case 'empty_summary':
      return 'Tavus no pudo producir un resumen con contenido a partir de las observaciones disponibles.';
    case 'summary_error':
      return 'Ocurrio un error al generar el resumen de percepcion.';
    default:
      return 'No hay contenido de analisis disponible para esta conversacion.';
  }
}

function ClientInfoCard({ client }: { client: ClientRecord }) {
  return (
    <div className="mb-4 overflow-hidden rounded-2xl border border-emerald-200/70 bg-gradient-to-br from-emerald-50/60 via-white to-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-100/70 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-emerald-600 text-white shadow-sm">
            <UserRound size={13} />
          </span>
          <div>
            <div className="text-[11px] font-bold text-emerald-950">Datos del cliente</div>
            <div className="text-[9px] text-emerald-700/60">
              {client.source} · Registro: {client.date ?? 'sin fecha'}
            </div>
          </div>
        </div>
        {client.stage && (
          <span className="rounded-full bg-white/80 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-emerald-700 ring-1 ring-inset ring-emerald-200">
            {client.stage}
          </span>
        )}
      </div>

      <div className="grid gap-2.5 p-4 sm:grid-cols-2">
        <ClientField icon={UserRound} label="Nombre" value={client.name} />
        <ClientField icon={Building2} label="Empresa" value={client.company} />
        <ClientField
          icon={Phone}
          label="Telefono"
          value={client.phone}
          href={client.phone ? `tel:${client.phone.replace(/[^\d+]/g, '')}` : null}
        />
        <ClientField
          icon={Mail}
          label="Correo"
          value={client.email}
          href={client.email ? `mailto:${client.email}` : null}
        />
      </div>

      <div className="grid gap-2 px-4 pb-4 sm:grid-cols-3">
        <div className="rounded-lg border border-emerald-100 bg-white/80 px-2.5 py-2">
          <div className="mb-1 flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-slate-400">
            <FileText size={10} />
            PDF
          </div>
          {client.pdfLink && /^https?:\/\//i.test(client.pdfLink) ? (
            <a
              href={client.pdfLink}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[10px] font-semibold text-brand-600 underline decoration-brand-200 underline-offset-2"
            >
              Abrir PDF
              <ExternalLink size={9} />
            </a>
          ) : (
            <span className="block truncate text-[10px] text-slate-600" title={client.pdfFile ?? undefined}>
              {client.pdfFile || 'No registrado'}
            </span>
          )}
        </div>
        <div className="rounded-lg border border-emerald-100 bg-white/80 px-2.5 py-2">
          <div className="mb-1 text-[9px] font-bold uppercase tracking-wider text-slate-400">Envio correo</div>
          <ClientStatusBadge value={client.emailStatus} />
        </div>
        <div className="rounded-lg border border-emerald-100 bg-white/80 px-2.5 py-2">
          <div className="mb-1 text-[9px] font-bold uppercase tracking-wider text-slate-400">Envio WhatsApp</div>
          <ClientStatusBadge value={client.whatsappStatus} />
        </div>
      </div>

      {client.incidents.length > 0 && (
        <div className="border-t border-amber-100 bg-amber-50/60 px-4 py-3">
          <div className="mb-1.5 flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-wider text-amber-700">
            <AlertTriangle size={11} />
            Novedades
          </div>
          <ul className="space-y-1">
            {client.incidents.map((incident, index) => (
              <li key={index} className="text-[10px] leading-relaxed text-amber-800/80">
                <span className="font-semibold">{incident.channel ?? 'Canal'}</span>
                {incident.reason ? ` · ${incident.reason}` : ''}
                {incident.date ? ` · ${incident.date}` : ''}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function ClientField({
  icon: Icon,
  label,
  value,
  href,
}: {
  icon: typeof UserRound;
  label: string;
  value: string | null;
  href?: string | null;
}) {
  return (
    <div className="flex min-w-0 items-start gap-2.5">
      <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white text-emerald-600 ring-1 ring-emerald-100">
        <Icon size={12} />
      </span>
      <div className="min-w-0">
        <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">{label}</div>
        {value && href ? (
          <a
            href={href}
            className="block truncate text-[11px] font-semibold text-slate-700 underline decoration-slate-200 underline-offset-2 hover:text-brand-700"
          >
            {value}
          </a>
        ) : (
          <div className={`truncate text-[11px] font-semibold ${value ? 'text-slate-700' : 'text-slate-300'}`}>
            {value || 'No registrado'}
          </div>
        )}
      </div>
    </div>
  );
}

function TranscriptBubble({ turn }: { turn: TranscriptTurn }) {
  const accent = roleAccent(turn.role);
  const timestamp = turnTimestamp(turn);
  const absolute = absoluteTimestamp(turn);
  const isUser = turn.role === 'user';
  const isSystem = turn.role !== 'assistant' && turn.role !== 'user';

  if (isSystem) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 bg-white/60 px-3.5 py-2.5">
        <div className="flex items-center justify-between gap-3">
          <span className={`inline-flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-wider ${accent.text}`}>
            <Sparkles size={10} />
            {turn.roleLabel}
          </span>
          {timestamp && (
            <span className="font-mono text-[9px] text-slate-400" title={absolute ?? undefined}>
              {timestamp}
            </span>
          )}
        </div>
        <p
          className={`transcript-text mt-1 text-[11px] leading-relaxed ${
            turn.role === 'tool' ? 'font-mono text-slate-600' : 'text-slate-500'
          }`}
        >
          {turn.content}
        </p>
      </div>
    );
  }

  return (
    <div className={`flex items-start gap-2.5 ${isUser ? 'flex-row-reverse' : ''}`}>
      <span
        className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg text-[9px] font-bold shadow-sm ${accent.avatar}`}
      >
        {turn.role === 'assistant' ? 'AI' : 'U'}
      </span>
      <div className={`flex min-w-0 max-w-[86%] flex-col ${isUser ? 'items-end' : 'items-start'}`}>
        <div className="mb-1 flex items-center gap-2 px-0.5">
          <span className={`text-[9.5px] font-bold uppercase tracking-wider ${accent.text}`}>
            {turn.role === 'assistant' ? 'PAL' : 'Usuario'}
          </span>
          {timestamp && (
            <span className="font-mono text-[9px] text-slate-400" title={absolute ?? undefined}>
              {timestamp}
            </span>
          )}
        </div>
        <div
          className={`transcript-text rounded-2xl border px-3.5 py-2.5 text-[12.5px] leading-relaxed text-slate-700 shadow-sm ${accent.bubble} ${
            isUser ? 'rounded-tr-md' : 'rounded-tl-md'
          }`}
        >
          {turn.content}
        </div>
      </div>
    </div>
  );
}

function EmptyTranscript({ detail }: { detail: ConversationDetail }) {
  const config = {
    active: {
      icon: Clock3,
      tone: 'bg-sky-50 text-sky-600 ring-sky-100',
      title: 'La conversacion sigue activa',
      text:
        detail.error ??
        'Tavus genera la transcripcion al finalizar la conversacion. Vuelve a extraer cuando haya terminado.',
    },
    no_transcript: {
      icon: FileQuestion,
      tone: 'bg-amber-50 text-amber-600 ring-amber-100',
      title: 'Sin transcripcion disponible',
      text:
        'Tavus no devolvio el evento application.transcription_ready para esta conversacion. Puede que no se haya generado o que la conversacion no tuviera audio.',
    },
    error: {
      icon: AlertTriangle,
      tone: 'bg-rose-50 text-rose-600 ring-rose-100',
      title: 'Error al extraer la transcripcion',
      text: detail.error ?? 'Ocurrio un error al consultar el detalle de la conversacion.',
    },
    pending: {
      icon: Loader2,
      tone: 'bg-slate-100 text-slate-500 ring-slate-200',
      title: 'Extraccion pendiente',
      text: 'Esta conversacion aun no ha sido procesada.',
    },
    processing: {
      icon: Loader2,
      tone: 'bg-brand-50 text-brand-600 ring-brand-100',
      title: 'Procesando',
      text: 'Se esta consultando el detalle de la conversacion en Tavus.',
    },
    completed: {
      icon: FileQuestion,
      tone: 'bg-amber-50 text-amber-600 ring-amber-100',
      title: 'Sin turnos',
      text: 'La transcripcion esta vacia.',
    },
  }[detail.extractionStatus];

  const Icon = config.icon;
  const spinning = detail.extractionStatus === 'pending' || detail.extractionStatus === 'processing';

  return (
    <div className="mx-auto mt-8 max-w-sm rounded-2xl border border-slate-200/80 bg-white p-6 text-center shadow-panel">
      <span className={`mx-auto grid h-12 w-12 place-items-center rounded-xl ring-1 ${config.tone}`}>
        <Icon size={21} className={spinning ? 'animate-spin' : ''} />
      </span>
      <h3 className="mt-3 text-[14px] font-bold tracking-tight text-slate-900">{config.title}</h3>
      <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{config.text}</p>
      <div className="mt-4 rounded-xl bg-slate-50 px-3 py-2 text-left">
        <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Estado de extraccion</div>
        <div className="mt-0.5 text-[10.5px] text-slate-600">{detail.error ?? 'Procesado correctamente'}</div>
      </div>
    </div>
  );
}
