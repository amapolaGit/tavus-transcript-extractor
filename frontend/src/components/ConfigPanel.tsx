import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  ListChecks,
  Loader2,
  LockKeyhole,
  MessagesSquare,
  RefreshCw,
  ScanLine,
  Server,
  ShieldCheck,
  Sparkles,
  Unplug,
} from 'lucide-react';
import type { JobStatus, PublicConfig, SessionInfo } from '../types';
import { formatDate } from '../lib/format';

interface ConfigPanelProps {
  session: SessionInfo | null;
  job: JobStatus | null;
  starting: boolean;
  maxConcurrency?: number;
  publicConfig: PublicConfig | null;
  isAdmin: boolean;
  onConnect: (apiKey: string, palId: string) => Promise<SessionInfo>;
  onConnectDefaults: () => Promise<SessionInfo>;
  onStart: (concurrency: number) => Promise<void>;
  onDisconnect: () => Promise<void>;
}

const CONCURRENCY_OPTIONS = [1, 2, 3, 4, 5];

const STEPS = [
  {
    icon: ListChecks,
    title: 'Descubrimiento paginado',
    text: 'Recorre todas las paginas de /v2/conversations hasta agotar total_count, sin limitarse a las recientes.',
  },
  {
    icon: Fingerprint,
    title: 'Filtrado por PAL',
    text: 'Conserva unicamente las conversaciones cuyo pal_id coincide exactamente con el PAL indicado.',
  },
  {
    icon: ScanLine,
    title: 'Detalle verbose',
    text: 'Consulta GET /v2/conversations/{id}?verbose=true para recuperar los eventos de la conversacion.',
  },
  {
    icon: MessagesSquare,
    title: 'Normalizacion',
    text: 'Conserva solo los turnos del PAL y del usuario con sus timestamps; descarta prompts, sistema y herramientas.',
  },
];

export function ConfigPanel({
  session,
  job,
  starting,
  maxConcurrency = 5,
  publicConfig,
  isAdmin,
  onConnect,
  onConnectDefaults,
  onStart,
  onDisconnect,
}: ConfigPanelProps) {
  const [apiKey, setApiKey] = useState('');
  const [palId, setPalId] = useState(session?.pal.palId ?? '');
  const [showKey, setShowKey] = useState(false);
  const [concurrency, setConcurrency] = useState(3);
  const [error, setError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [connectingDefaults, setConnectingDefaults] = useState(false);
  const [changing, setChanging] = useState(false);
  const [manualMode, setManualMode] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  const showConnected = Boolean(session) && !changing;
  const defaults = publicConfig?.defaultTavusCredentials;
  const showDefaultCredentials = Boolean(defaults?.configured) && !showConnected && !manualMode;
  const concurrencyMax = Math.min(5, Math.max(1, maxConcurrency));
  const runLabel = job?.running
    ? 'Sincronizacion en curso'
    : job
      ? 'Sincronizar novedades'
      : 'Iniciar sincronizacion';

  useEffect(() => {
    if (!session) {
      setManualMode(false);
      setChanging(false);
    }
  }, [session]);

  async function handleConnectDefaults() {
    setError(null);
    setConnectingDefaults(true);
    try {
      await onConnectDefaults();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible conectar con las credenciales del servidor.');
    } finally {
      setConnectingDefaults(false);
    }
  }

  async function handleConnect(event: FormEvent) {
    event.preventDefault();
    setError(null);

    const cleanKey = apiKey.trim();
    const cleanPal = palId.trim();

    if (cleanKey.length < 8) {
      setError('Ingresa una API Key valida de Tavus.');
      return;
    }
    if (!/^[A-Za-z0-9_-]{3,64}$/.test(cleanPal)) {
      setError('El PAL ID no tiene un formato valido (3-64 caracteres alfanumericos, guiones o guiones bajos).');
      return;
    }

    setConnecting(true);
    try {
      await onConnect(cleanKey, cleanPal);
      setApiKey('');
      setChanging(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible validar la conexion.');
    } finally {
      setConnecting(false);
    }
  }

  async function handleStart() {
    setError(null);
    try {
      await onStart(concurrency);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible iniciar la extraccion.');
    }
  }

  async function handleDisconnect() {
    setDisconnecting(true);
    try {
      await onDisconnect();
    } finally {
      setDisconnecting(false);
    }
  }

  return (
    <div className="animate-fade-up space-y-5">
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-panel">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-6">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-brand-100">
                <KeyRound size={18} />
              </span>
              <div>
                <h2 className="text-[16px] font-bold tracking-tight text-slate-900">Conexion con Tavus</h2>
                <p className="text-[12.5px] text-slate-500">Credenciales procesadas solo en el backend</p>
              </div>
            </div>
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Paso 1
            </span>
          </div>

          <div className="p-5 sm:p-6">
            {showConnected && session ? (
              <div className="space-y-5">
                <div className="relative overflow-hidden rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50 via-white to-white p-5">
                  <div className="pointer-events-none absolute -right-8 -top-10 h-36 w-36 rounded-full bg-emerald-200/30 blur-2xl" />
                  <div className="relative flex items-start gap-3.5">
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-600 text-white shadow-md shadow-emerald-900/15">
                      <CheckCircle2 size={21} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-[16px] font-bold text-emerald-950">Conexion validada correctamente</h3>
                      <p className="mt-0.5 text-[13px] leading-relaxed text-emerald-800/70">
                        Tavus confirmo la API Key y el PAL. Ya puedes lanzar la sincronizacion.
                      </p>
                    </div>
                  </div>

                  <div className="relative mt-4 grid gap-3 sm:grid-cols-3">
                    <InfoTile label="PAL" value={session.pal.palName} mono={false} />
                    <InfoTile label="PAL ID" value={session.pal.palId} mono />
                    <InfoTile
                      label="Conversaciones en la cuenta"
                      value={
                        session.account.totalConversations !== null
                          ? new Intl.NumberFormat('es-ES').format(session.account.totalConversations)
                          : 'No informado'
                      }
                      mono={false}
                    />
                  </div>
                  <div className="relative mt-3 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-emerald-800/60">
                    <span>Validada el {formatDate(session.createdAt)}</span>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setChanging(true)}
                        className="font-semibold text-emerald-800 underline decoration-emerald-300 underline-offset-2 transition hover:text-emerald-950"
                      >
                        Usar otras credenciales
                      </button>
                    )}
                  </div>
                </div>

                {isAdmin ? (
                <div className="rounded-2xl border border-slate-200 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-[15px] font-bold text-slate-900">Parametros de sincronizacion</h3>
                      <p className="mt-0.5 text-[12.5px] text-slate-500">
                        Se descubre todo el historial y solo se consulta el detalle de las conversaciones nuevas o
                        modificadas. El resto se lee desde MySQL.
                      </p>
                    </div>
                    <span className="rounded-full bg-brand-50 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-brand-700">
                      Paso 2
                    </span>
                  </div>

                  <div className="mt-4">
                    <div className="flex items-center justify-between">
                      <label className="text-[12px] font-semibold uppercase tracking-wider text-slate-500">
                        Concurrencia
                      </label>
                      <span className="text-[11.5px] text-slate-400">
                        {concurrency} solicitud{concurrency === 1 ? '' : 'es'} simultanea{concurrency === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div className="mt-2 grid grid-cols-5 gap-1.5">
                      {CONCURRENCY_OPTIONS.filter((value) => value <= concurrencyMax).map((value) => (
                        <button
                          key={value}
                          type="button"
                          onClick={() => setConcurrency(value)}
                          className={`h-9 rounded-lg text-[13px] font-bold transition ${
                            concurrency === value
                              ? 'bg-slate-900 text-white shadow-sm'
                              : 'border border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-slate-800'
                          }`}
                        >
                          {value}
                        </button>
                      ))}
                    </div>
                    <p className="mt-2 text-[11.5px] leading-relaxed text-slate-400">
                      Mayor concurrencia acelera el proceso. El backend aplica espaciado entre solicitudes y
                      reintentos ante 429 o 5xx.
                    </p>
                  </div>

                  <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center">
                    <button
                      type="button"
                      onClick={handleStart}
                      disabled={starting || job?.running}
                      className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-brand-600 px-5 text-[14px] font-semibold text-white shadow-lg shadow-brand-900/15 transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {starting || job?.running ? (
                        <Loader2 size={16} className="animate-spin" />
                      ) : (
                        <Sparkles size={16} />
                      )}
                      {job?.running ? 'Sincronizando...' : runLabel}
                      {!starting && !job?.running && <ArrowRight size={15} />}
                    </button>
                    <button
                      type="button"
                      onClick={handleDisconnect}
                      disabled={disconnecting || job?.running}
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-[13px] font-semibold text-slate-500 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                    >
                      {disconnecting ? <Loader2 size={14} className="animate-spin" /> : <Unplug size={14} />}
                      Desconectar
                    </button>
                  </div>

                  {job?.stats && job.stats.total > 0 && (
                    <p className="mt-3 text-[11.5px] text-slate-400">
                      Ultimo proceso: {job.stats.newConversations} nuevas, {job.stats.updatedConversations}{' '}
                      actualizadas y {job.stats.skipped} ya estaban al dia. Total almacenado: {job.stats.total}.
                    </p>
                  )}

                  {publicConfig?.autoSync?.enabled && (
                    <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-100 bg-emerald-50/70 px-3 py-2 text-[11.5px] text-emerald-800">
                      <RefreshCw size={12} className="shrink-0 text-emerald-600" />
                      <span>
                        Sincronizacion automatica activa
                        {publicConfig.autoSync.intervalMinutes > 0
                          ? ` cada ${publicConfig.autoSync.intervalMinutes} min`
                          : ' al iniciar el backend'}
                        .
                      </span>
                    </div>
                  )}
                </div>
                ) : (
                  <div className="rounded-2xl border border-slate-200 p-5">
                    <div className="flex items-start gap-2.5">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-500">
                        <ShieldCheck size={16} />
                      </span>
                      <div>
                        <h3 className="text-[15px] font-bold text-slate-900">Modo consulta</h3>
                        <p className="mt-0.5 text-[12.5px] leading-relaxed text-slate-500">
                          La conexion con Tavus y las sincronizaciones las gestiona un administrador.
                          Puedes revisar conversaciones, traducir la percepcion y exportar.
                        </p>
                      </div>
                    </div>

                    {publicConfig?.autoSync?.enabled && (
                      <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-100 bg-emerald-50/70 px-3 py-2 text-[11.5px] text-emerald-800">
                        <RefreshCw size={12} className="shrink-0 text-emerald-600" />
                        <span>
                          Sincronizacion automatica activa
                          {publicConfig.autoSync.intervalMinutes > 0
                            ? ` cada ${publicConfig.autoSync.intervalMinutes} min`
                            : ' al iniciar el backend'}
                          .
                        </span>
                      </div>
                    )}

                    {job?.stats && job.stats.total > 0 && (
                      <p className="mt-3 text-[11.5px] text-slate-400">
                        Total almacenado: {job.stats.total} conversaciones. Ultima corrida:{' '}
                        {job.stats.newConversations} nuevas y {job.stats.updatedConversations} actualizadas.
                      </p>
                    )}
                  </div>
                )}
              </div>
            ) : showDefaultCredentials ? (
              <div className="space-y-4">
                <div className="relative overflow-hidden rounded-2xl border border-brand-200/80 bg-gradient-to-br from-brand-50 via-white to-white p-5">
                  <div className="pointer-events-none absolute -right-10 -top-12 h-40 w-40 rounded-full bg-brand-200/40 blur-3xl" />
                  <div className="relative flex items-start gap-3.5">
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-600 text-white shadow-md shadow-brand-900/15">
                      <Server size={20} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-[16px] font-bold text-slate-900">
                        Credenciales configuradas en el servidor
                      </h3>
                      <p className="mt-0.5 text-[12.5px] leading-relaxed text-slate-500">
                        La API Key de Tavus vive solo en el backend. No necesitas pegarla en el navegador.
                      </p>
                    </div>
                  </div>

                  <div className="relative mt-4 grid gap-2 sm:grid-cols-2">
                    <div className="rounded-xl border border-brand-100 bg-white/80 px-3 py-2.5">
                      <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-brand-700/50">
                        {defaults?.source === 'TAVUS_PERSONA_ID' ? 'PAL / Persona ID' : 'PAL ID'}
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[11.5px] font-semibold text-slate-700">
                        {defaults?.palId ?? 'Configurado'}
                      </div>
                    </div>
                    <div className="rounded-xl border border-brand-100 bg-white/80 px-3 py-2.5">
                      <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-brand-700/50">
                        Origen
                      </div>
                      <div className="mt-0.5 text-[11.5px] font-semibold text-slate-700">
                        Variables del servidor
                      </div>
                    </div>
                  </div>

                  <div className="relative mt-3 rounded-xl border border-amber-200/70 bg-amber-50/80 px-3 py-2 text-[11px] leading-relaxed text-amber-800">
                    Cualquier usuario con acceso a esta aplicacion podra usar estas credenciales. Mantén el login
                    protegido y comparte cuentas solo con personas autorizadas.
                  </div>

                  {publicConfig?.autoSync?.enabled && (
                    <div className="relative mt-2 flex items-center gap-2 rounded-xl border border-emerald-100 bg-emerald-50/70 px-3 py-2 text-[11px] text-emerald-800">
                      <RefreshCw size={11} className="shrink-0 text-emerald-600" />
                      <span>
                        Sincronizacion automatica activa
                        {publicConfig.autoSync.intervalMinutes > 0
                          ? ` cada ${publicConfig.autoSync.intervalMinutes} min`
                          : ' al iniciar el backend'}
                        .
                      </span>
                    </div>
                  )}

                  <div className="relative mt-4 flex flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      onClick={handleConnectDefaults}
                      disabled={connectingDefaults}
                      className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-brand-600 px-5 text-[14px] font-semibold text-white shadow-lg shadow-brand-900/15 transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {connectingDefaults ? (
                        <Loader2 size={16} className="animate-spin" />
                      ) : (
                        <ShieldCheck size={16} />
                      )}
                      {connectingDefaults ? 'Validando...' : isAdmin ? 'Conectar con Tavus' : 'Reintentar conexion'}
                      {!connectingDefaults && <ArrowRight size={15} />}
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          setManualMode(true);
                          setError(null);
                        }}
                        className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-[12.5px] font-semibold text-slate-500 transition hover:bg-slate-50 hover:text-slate-700"
                      >
                        <KeyRound size={13} />
                        Usar otras credenciales
                      </button>
                    )}
                  </div>
                </div>

                {error && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3">
                    <AlertCircle size={15} className="mt-0.5 shrink-0 text-rose-500" />
                    <p className="text-[12.5px] leading-relaxed text-rose-700">{error}</p>
                  </div>
                )}

                <p className="text-center text-[11px] leading-relaxed text-slate-400">
                  Variables: <code className="font-mono">TAVUS_API_KEY</code>,{' '}
                  <code className="font-mono">TAVUS_PAL_ID</code> y opcionales{' '}
                  <code className="font-mono">TAVUS_REPLICA_ID</code> /{' '}
                  <code className="font-mono">TAVUS_PERSONA_ID</code>.
                </p>
              </div>
            ) : isAdmin ? (
              <form onSubmit={handleConnect} className="space-y-4">
                {defaults?.configured && !session && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-100 bg-brand-50/60 px-3.5 py-2.5 text-[11.5px] text-brand-800">
                    <span>Hay credenciales configuradas en el servidor.</span>
                    <button
                      type="button"
                      onClick={() => {
                        setManualMode(false);
                        setError(null);
                      }}
                      className="font-semibold underline decoration-brand-300 underline-offset-2"
                    >
                      Usar credenciales del servidor
                    </button>
                  </div>
                )}

                {session && changing && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-[12.5px] leading-relaxed text-amber-800">
                    <AlertCircle size={15} className="mt-0.5 shrink-0" />
                    <div className="flex-1">
                      Al validar, se cerrara la sesion actual de Tavus. Las transcripciones guardadas en MySQL se
                      conservan.
                      <button
                        type="button"
                        onClick={() => setChanging(false)}
                        className="ml-1 font-semibold underline underline-offset-2"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}

                <div>
                  <label htmlFor="api-key" className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-slate-700">
                    Tavus API Key
                    <LockKeyhole size={12} className="text-slate-400" />
                  </label>
                  <div className="relative">
                    <KeyRound size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      id="api-key"
                      type={showKey ? 'text' : 'password'}
                      value={apiKey}
                      onChange={(event) => setApiKey(event.target.value)}
                      placeholder="Tu API Key de Tavus"
                      autoComplete="off"
                      spellCheck={false}
                      className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-10 pr-11 text-[14px] text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-brand-400 focus:bg-white focus:ring-4 focus:ring-brand-100"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((value) => !value)}
                      className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                      aria-label={showKey ? 'Ocultar API Key' : 'Mostrar API Key'}
                    >
                      {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                  <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-400">
                    Se envia al backend por HTTPS y se conserva solo en memoria. No se persiste ni se registra en logs.
                  </p>
                </div>

                <div>
                  <label htmlFor="pal-id" className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-slate-700">
                    PAL ID
                    <Fingerprint size={12} className="text-slate-400" />
                  </label>
                  <div className="relative">
                    <Fingerprint size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      id="pal-id"
                      type="text"
                      value={palId}
                      onChange={(event) => setPalId(event.target.value)}
                      placeholder="p22f53b7b4b9"
                      autoComplete="off"
                      spellCheck={false}
                      className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-10 pr-4 font-mono text-[13.5px] text-slate-800 outline-none transition placeholder:font-sans placeholder:text-slate-400 focus:border-brand-400 focus:bg-white focus:ring-4 focus:ring-brand-100"
                    />
                  </div>
                  <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-400">
                    Usa el <span className="font-semibold text-slate-500">PAL ID</span> (campo{' '}
                    <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px] text-slate-600">pal_id</code>).
                    No es intercambiable con el <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px] text-slate-600">persona_id</code> legado.
                  </p>
                </div>

                {error && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3">
                    <AlertCircle size={15} className="mt-0.5 shrink-0 text-rose-500" />
                    <p className="text-[12.5px] leading-relaxed text-rose-700">{error}</p>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={connecting || !apiKey.trim() || !palId.trim()}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 text-[14px] font-semibold text-white shadow-lg shadow-slate-900/10 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {connecting ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
                  {connecting ? 'Validando con Tavus...' : 'Validar conexion'}
                  {!connecting && <ArrowRight size={15} />}
                </button>

                <p className="text-center text-[11.5px] text-slate-400">
                  Se realizan dos lecturas de verificacion: Get PAL y List Conversations (limit=1).
                </p>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-200/70 bg-amber-50/80 px-3.5 py-3">
                  <AlertCircle size={15} className="mt-0.5 shrink-0 text-amber-600" />
                  <div>
                    <div className="text-[12.5px] font-semibold text-amber-900">
                      Tavus no esta configurado
                    </div>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-amber-800/80">
                      Tu cuenta es de consulta. Un administrador debe conectar Tavus con las
                      credenciales del servidor para que puedas ver las conversaciones.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-3 text-[11.5px] text-slate-500">
                  <ShieldCheck size={14} className="shrink-0 text-slate-400" />
                  Contacta al administrador si necesitas acceso a Tavus.
                </div>
              </div>
            )}
          </div>
        </section>

        <div className="space-y-5">
          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-panel">
            <div className="flex items-center gap-2">
              <Sparkles size={15} className="text-brand-600" />
              <h3 className="text-[14px] font-bold text-slate-900">Como funciona la extraccion</h3>
            </div>
            <ol className="mt-4 space-y-4">
              {STEPS.map((step, index) => {
                const Icon = step.icon;
                return (
                  <li key={step.title} className="relative flex gap-3">
                    {index < STEPS.length - 1 && (
                      <span className="absolute left-[15px] top-8 h-[calc(100%-8px)] w-px bg-slate-100" />
                    )}
                    <span className="relative z-10 grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-slate-200 bg-white text-slate-500">
                      <Icon size={14} />
                    </span>
                    <div className="min-w-0 pt-0.5">
                      <div className="text-[13px] font-semibold text-slate-800">{step.title}</div>
                      <p className="mt-0.5 text-[11.5px] leading-relaxed text-slate-500">{step.text}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>

          <section className="relative overflow-hidden rounded-2xl bg-slate-900 p-5 shadow-panel">
            <div className="pointer-events-none absolute -right-10 -top-12 h-40 w-40 rounded-full bg-brand-500/20 blur-3xl" />
            <div className="relative flex items-center gap-2 text-white">
              <ShieldCheck size={16} className="text-emerald-400" />
              <h3 className="text-[14px] font-bold">Seguridad por diseno</h3>
            </div>
            <ul className="relative mt-4 space-y-2.5">
              {[
                'La API Key nunca se devuelve al navegador.',
                'Las transcripciones y la percepcion se guardan en MySQL.',
                'La API Key de Tavus vive solo en memoria del backend.',
                'Solo lecturas: no se modifica ni elimina nada en Tavus.',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2 text-[11.5px] leading-relaxed text-slate-400">
                  <Check size={12} className="mt-0.5 shrink-0 text-emerald-400" />
                  {item}
                </li>
              ))}
            </ul>
            <div className="relative mt-4 flex items-center gap-2 border-t border-white/10 pt-3.5 text-[11px] uppercase tracking-wider text-slate-500">
              <Database size={11} />
              MySQL
              <span className="text-slate-700">·</span>
              Sincronizacion incremental
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-panel">
            <h3 className="px-1 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">
              Documentacion oficial
            </h3>
            <div className="mt-2 space-y-0.5">
              {[
                { label: 'Authentication', href: 'https://docs.tavus.io/api-reference/authentication' },
                { label: 'List Conversations', href: 'https://docs.tavus.io/api-reference/conversations/get-conversations' },
                { label: 'Get Conversation', href: 'https://docs.tavus.io/api-reference/conversations/get-conversation' },
                { label: 'PALs', href: 'https://docs.tavus.io/api-reference/pals/list-pals' },
              ].map((link) => (
                <a
                  key={link.label}
                  href={link.href}
                  target="_blank"
                  rel="noreferrer"
                  className="group flex items-center justify-between rounded-lg px-2.5 py-2 text-[12.5px] font-medium text-slate-600 transition hover:bg-slate-50 hover:text-brand-700"
                >
                  {link.label}
                  <ExternalLink size={11} className="text-slate-300 transition group-hover:text-brand-500" />
                </a>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function InfoTile({ label, value, mono }: { label: string; value: string; mono: boolean }) {
  return (
    <div className="rounded-xl border border-emerald-100 bg-white/80 px-3 py-2.5">
      <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-emerald-700/50">{label}</div>
      <div className={`mt-0.5 truncate text-[12.5px] font-semibold text-slate-800 ${mono ? 'font-mono text-[11.5px]' : ''}`}>
        {value}
      </div>
    </div>
  );
}
