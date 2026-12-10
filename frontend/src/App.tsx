import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ApiError,
  deleteSession,
  downloadExport,
  fetchConversations,
  fetchJob,
  fetchMe,
  fetchPublicConfig,
  fetchSession,
  getAuthToken,
  login,
  logout,
  retryFailed,
  setApiSession,
  setAuthToken,
  startExtraction,
  createSession,
  createSessionWithDefaults,
  type ExportKind,
} from './api';
import type {
  AuthUser,
  ConversationSummary,
  JobStatus,
  PublicConfig,
  SessionInfo,
  ToastMessage,
  View,
} from './types';
import { Sidebar } from './components/Sidebar';
import { Topbar } from './components/Topbar';
import { ConfigPanel } from './components/ConfigPanel';
import { Dashboard } from './components/Dashboard';
import { ConversationsView } from './components/ConversationsView';
import { ClientsView } from './components/ClientsView';
import { UsersView } from './components/UsersView';
import { TranscriptDrawer } from './components/TranscriptDrawer';
import { Toasts } from './components/Toasts';
import { Logo } from './components/Logo';
import { LoginScreen } from './components/LoginScreen';
import { ChangePasswordModal } from './components/ChangePasswordModal';

const STORAGE_KEY = 'tavus-transcript.session';
const VIEW_META: Record<View, { title: string; subtitle: string; section: string; crumb: string }> = {
  config: {
    title: 'Configuración',
    subtitle: 'Valida tu API Key y el PAL antes de iniciar la sincronización.',
    section: 'Administración',
    crumb: 'Configuración',
  },
  dashboard: {
    title: 'Panel de extracción',
    subtitle: 'Progreso en vivo, métricas del proceso y estado de las transcripciones.',
    section: 'Centralita',
    crumb: 'Panel',
  },
  conversations: {
    title: 'Conversaciones',
    subtitle: 'Explora, filtra y revisa cada transcripción asociada al PAL.',
    section: 'Centralita',
    crumb: 'Conversaciones',
  },
  clients: {
    title: 'Base de clientes',
    subtitle: 'Datos de contacto y seguimiento desde Google Sheets, solo lectura.',
    section: 'Datos',
    crumb: 'Base de clientes',
  },
  users: {
    title: 'Usuarios y accesos',
    subtitle: 'Crea cuentas, cambia roles y administra el acceso a la aplicación.',
    section: 'Administración',
    crumb: 'Usuarios y roles',
  },
};

export default function App() {
  const [booting, setBooting] = useState(true);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [view, setView] = useState<View>('config');
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [job, setJob] = useState<JobStatus | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [publicConfig, setPublicConfig] = useState<PublicConfig | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [starting, setStarting] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState<ExportKind | null>(null);
  const previousPhase = useRef<string | null>(null);
  const toastCounter = useRef(0);
  const autoConnectAttempted = useRef(false);
  const autoConnectInFlight = useRef(false);
  const lastSeenJobId = useRef<string | null>(null);

  const notify = useCallback(
    (type: ToastMessage['type'], title: string, message?: string) => {
      toastCounter.current += 1;
      const id = toastCounter.current;
      setToasts((current) => [...current.slice(-3), { id, type, title, message }]);
      window.setTimeout(() => {
        setToasts((current) => current.filter((toast) => toast.id !== id));
      }, 6500);
    },
    [],
  );

  const dismissToast = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const clearLocalSession = useCallback(() => {
    autoConnectAttempted.current = true;
    window.sessionStorage.removeItem(STORAGE_KEY);
    setApiSession(null);
    setSession(null);
    setSessionReady(false);
    setJob(null);
    setConversations([]);
    setSelectedId(null);
    setView('config');
    previousPhase.current = null;
  }, []);

  const handleAuthError = useCallback(
    (error: unknown): boolean => {
      if (!(error instanceof ApiError) || error.status !== 401) return false;

      if (error.code.startsWith('AUTH_')) {
        clearLocalSession();
        setAuthUser(null);
        notify('info', 'Sesion de usuario expirada', 'Vuelve a iniciar sesion.');
        return true;
      }

      clearLocalSession();
      notify('info', 'Sesion de Tavus finalizada', 'La conexion expiro. Vuelve a validar la API Key.');
      return true;
    },
    [clearLocalSession, notify],
  );

  const handleLogin = useCallback(async (email: string, password: string): Promise<void> => {
    const response = await login(email, password);
    autoConnectAttempted.current = false;
    setSessionReady(false);
    setAuthToken(response.token);
    setAuthUser(response.user);
    setView(response.user.role === 'admin' ? 'config' : 'dashboard');
    previousPhase.current = null;
  }, []);

  const handleLogout = useCallback(async (): Promise<void> => {
    try {
      await deleteSession();
    } catch {
      // La sesion de Tavus pudo haber expirado; igualmente se cierra la sesion local.
    }
    clearLocalSession();
    autoConnectAttempted.current = false;
    setSessionReady(false);
    try {
      await logout();
    } catch {
      setAuthToken(null);
    }
    setAuthUser(null);
    notify('info', 'Sesion cerrada', 'Puedes volver a iniciar sesion cuando quieras.');
  }, [clearLocalSession, notify]);

  // Autenticacion: valida el token guardado en el navegador.
  useEffect(() => {
    let active = true;
    const token = getAuthToken();
    if (!token) {
      setBooting(false);
      return () => {
        active = false;
      };
    }

    fetchMe()
      .then((response) => {
        if (active) setAuthUser(response.user);
      })
      .catch(() => {
        setAuthToken(null);
        if (active) {
          setAuthUser(null);
          setBooting(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (authUser && authUser.role !== 'admin' && view === 'config') {
      setView('dashboard');
    }
  }, [authUser, view]);

  useEffect(() => {
    if (!authUser) return;

    let active = true;
    fetchPublicConfig()
      .then((config) => {
        if (active) setPublicConfig(config);
      })
      .catch(() => {
        // Si el backend no responde, la UI mantiene el formulario manual.
      });
    return () => {
      active = false;
    };
  }, [authUser]);

  // Restaurar la sesion de Tavus (solo el ID; la API Key permanece en el backend).
  useEffect(() => {
    if (!authUser) return;

    const stored = window.sessionStorage.getItem(STORAGE_KEY);
    if (!stored) {
      setSessionReady(true);
      setBooting(false);
      return;
    }

    let cancelled = false;
    setApiSession(stored);

    (async () => {
      try {
        const restored = await fetchSession();
        if (cancelled) return;
        setSession(restored.session);
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          window.sessionStorage.removeItem(STORAGE_KEY);
          setApiSession(null);
        } else if (!cancelled) {
          notify('error', 'No se pudo restaurar la sesion', error instanceof Error ? error.message : undefined);
        }
      } finally {
        if (!cancelled) {
          setSessionReady(true);
          setBooting(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authUser, notify]);

  // Al conectar o restaurar, carga el ultimo estado guardado en MySQL.
  useEffect(() => {
    if (!session) return;

    let active = true;
    (async () => {
      try {
        const jobResponse = await fetchJob();
        if (!active) return;
        if (jobResponse.job) {
          setJob(jobResponse.job);
          if (jobResponse.job.running || jobResponse.job.stats.total > 0) {
            setView((current) => (current === 'config' ? 'dashboard' : current));
          }
        }
        const list = await fetchConversations();
        if (active) setConversations(list.conversations);
      } catch (error) {
        if (active) handleAuthError(error);
      }
    })();

    return () => {
      active = false;
    };
  }, [session?.pal.palId, session?.createdAt, handleAuthError]);

  // Poll del job mientras la extraccion esta en curso.
  useEffect(() => {
    if (!session || !job?.running) return;

    let active = true;
    const interval = window.setInterval(async () => {
      try {
        const response = await fetchJob();
        if (!active) return;
        setJob(response.job);
        if (response.job && !response.job.running) {
          const list = await fetchConversations();
          if (active) setConversations(list.conversations);
        }
      } catch (error) {
        if (active) handleAuthError(error);
      }
    }, 1600);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [session, job?.running, handleAuthError]);

  useEffect(() => {
    if (job?.id) lastSeenJobId.current = job.id;
  }, [job?.id]);

  // Vigila sincronizaciones automaticas aunque el usuario no las haya iniciado.
  useEffect(() => {
    if (!session || job?.running || !publicConfig?.autoSync?.enabled) return;

    let active = true;
    const interval = window.setInterval(async () => {
      try {
        const response = await fetchJob();
        if (!active || !response.job) return;
        const isNewJob = response.job.id !== lastSeenJobId.current;
        lastSeenJobId.current = response.job.id;
        setJob(response.job);
        if (isNewJob) {
          const list = await fetchConversations();
          if (active) setConversations(list.conversations);
        }
      } catch (error) {
        if (active) handleAuthError(error);
      }
    }, 45_000);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [session, job?.running, publicConfig?.autoSync?.enabled, handleAuthError]);

  // Refresco del listado (al iniciar, durante el proceso y al finalizar).
  useEffect(() => {
    if (!session || !job) return;

    let active = true;
    const load = async () => {
      try {
        const list = await fetchConversations();
        if (active) setConversations(list.conversations);
      } catch (error) {
        if (active) handleAuthError(error);
      }
    };

    void load();
    let interval: number | null = null;
    if (job.running) interval = window.setInterval(load, 3500);

    return () => {
      active = false;
      if (interval !== null) window.clearInterval(interval);
    };
  }, [session, job?.id, job?.running, job?.phase, handleAuthError]);

  // Notificaciones de transicion de fase.
  useEffect(() => {
    if (!job) {
      previousPhase.current = null;
      return;
    }
    const previous = previousPhase.current;
    previousPhase.current = job.phase;

    if (!previous || previous === job.phase) return;

    if (job.phase === 'completed') {
      notify(
        'success',
        'Sincronizacion completada',
        `${job.stats.newConversations} nuevas, ${job.stats.updatedConversations} actualizadas y ${job.stats.skipped} ya estaban al dia. ${job.stats.available} transcripciones disponibles.`,
      );
    } else if (job.phase === 'failed') {
      notify('error', 'La sincronizacion se detuvo', job.error ?? 'Revisa el detalle en el panel.');
    }
  }, [job?.phase, job?.id, notify, job?.stats.available, job?.stats.total, job?.stats.skipped, job?.stats.newConversations, job?.stats.updatedConversations, job?.error]);

  const applyConnectedSession = useCallback(
    (sessionId: string, sessionInfo: SessionInfo, detail: string, notifyUser = true): void => {
      window.sessionStorage.setItem(STORAGE_KEY, sessionId);
      setApiSession(sessionId);
      setSession(sessionInfo);
      setJob(null);
      setConversations([]);
      setSelectedId(null);
      previousPhase.current = null;
      if (notifyUser) notify('success', 'Conexion validada', detail);
      else notify('info', 'Conexion automatica con Tavus', detail);
    },
    [notify],
  );

  const handleConnect = useCallback(
    async (apiKey: string, palId: string): Promise<SessionInfo> => {
      if (session) {
        try {
          await deleteSession();
        } catch {
          // Si la sesion anterior ya expiro, continuamos con la nueva.
        }
        clearLocalSession();
      }

      const response = await createSession(apiKey, palId);
      applyConnectedSession(
        response.sessionId,
        response.session,
        `${response.session.pal.palName} · PAL ${response.session.pal.palId}`,
      );
      return response.session;
    },
    [session, notify, clearLocalSession, applyConnectedSession],
  );

  const handleConnectDefaults = useCallback(async (): Promise<SessionInfo> => {
    if (session) {
      try {
        await deleteSession();
      } catch {
        // Si la sesion anterior ya expiro, continuamos con la nueva.
      }
      clearLocalSession();
    }

    const response = await createSessionWithDefaults();
    applyConnectedSession(
      response.sessionId,
      response.session,
      `${response.session.pal.palName} · credenciales del servidor`,
    );
    return response.session;
  }, [session, clearLocalSession, applyConnectedSession]);

  // Conexion automatica con Tavus si el servidor tiene credenciales.
  useEffect(() => {
    if (!authUser || !sessionReady || session || autoConnectAttempted.current) return;
    if (autoConnectInFlight.current) return;

    const defaults = publicConfig?.defaultTavusCredentials;
    if (!defaults?.configured) return;

    autoConnectAttempted.current = true;
    autoConnectInFlight.current = true;

    (async () => {
      try {
        const response = await createSessionWithDefaults();
        if (!getAuthToken()) return;
        applyConnectedSession(
          response.sessionId,
          response.session,
          `${response.session.pal.palName} · conexion automatica`,
          false,
        );
        if (authUser.role !== 'admin') setView('dashboard');
      } catch (error) {
        if (!getAuthToken()) return;
        notify(
          'info',
          'Conexion automatica no disponible',
          error instanceof Error
            ? error.message
            : 'Usa las credenciales del servidor o ingresa tu API Key manualmente.',
        );
      } finally {
        autoConnectInFlight.current = false;
      }
    })();
  }, [authUser, sessionReady, session, publicConfig, applyConnectedSession, notify]);

  const handleStart = useCallback(
    async (concurrency = 3) => {
      if (!session) throw new Error('Primero valida la conexion con Tavus.');

      setStarting(true);
      try {
        const response = await startExtraction(concurrency);
        setJob(response.job);
        previousPhase.current = null;
        setView('dashboard');
        const list = await fetchConversations();
        setConversations(list.conversations);
        notify(
          'info',
          'Sincronizacion iniciada',
          `Se consultaran solo conversaciones nuevas o actualizadas del PAL ${session.pal.palId}.`,
        );
      } finally {
        setStarting(false);
      }
    },
    [session, notify],
  );

  const handleRetry = useCallback(async () => {
    setRetrying(true);
    try {
      const response = await retryFailed();
      setJob(response.job);
      notify('info', 'Reintentando conversaciones fallidas', 'Solo se volveran a consultar las que terminaron en error.');
    } catch (error) {
      if (!handleAuthError(error)) {
        notify('error', 'No se pudo reintentar', error instanceof Error ? error.message : undefined);
      }
    } finally {
      setRetrying(false);
    }
  }, [notify, handleAuthError]);

  const refreshAll = useCallback(async () => {
    if (!session) return;
    setRefreshing(true);
    try {
      const jobResponse = await fetchJob();
      setJob(jobResponse.job);
      const list = await fetchConversations();
      setConversations(list.conversations);
    } catch (error) {
      if (!handleAuthError(error)) {
        notify('error', 'No se pudo actualizar', error instanceof Error ? error.message : undefined);
      }
    } finally {
      setRefreshing(false);
    }
  }, [session, notify, handleAuthError]);

  const handleExport = useCallback(
    async (kind: ExportKind) => {
      setExporting(kind);
      try {
        await downloadExport(kind);
        notify(
          'success',
          kind === 'excel' ? 'Excel generado' : 'CSV generado',
          'La descarga con todas las transcripciones comenzo.',
        );
      } catch (error) {
        if (!handleAuthError(error)) {
          notify('error', 'No se pudo exportar', error instanceof Error ? error.message : undefined);
        }
      } finally {
        setExporting(null);
      }
    },
    [notify, handleAuthError],
  );

  const handleDisconnect = useCallback(async () => {
    const confirmed = window.confirm(
      job?.running
        ? 'Hay una sincronizacion en curso. Si desconectas, el proceso se detendra, pero lo ya guardado en MySQL se conserva. ¿Continuar?'
        : 'Se cerrara la conexion con Tavus. Las transcripciones guardadas en MySQL seguiran disponibles. ¿Continuar?',
    );
    if (!confirmed) return;

    try {
      await deleteSession();
    } catch {
      // La sesion pudo haber expirado; igualmente se limpia el estado local.
    }
    clearLocalSession();
    notify('info', 'Conexion cerrada', 'La API Key se elimino del backend. Los datos permanecen en MySQL.');
  }, [job?.running, clearLocalSession, notify]);

  const available = job?.stats.available ?? 0;
  const isAdmin = authUser?.role === 'admin';
  const activeView: View = view === 'config' && !isAdmin ? 'dashboard' : view;
  const meta = VIEW_META[activeView];
  const subtitle =
    session && activeView !== 'config' ? `${meta.subtitle} PAL: ${session.pal.palName}.` : meta.subtitle;

  if (booting) {
    return (
      <div className="grid min-h-screen place-items-center bg-canvas">
        <div className="animate-fade-in flex flex-col items-center gap-5">
          <Logo />
          <div className="flex items-center gap-2 text-[12px] font-medium text-[#5b6f86]">
            <span className="h-1.5 w-1.5 animate-soft-pulse rounded-full bg-brand-500" />
            Restaurando sesión...
          </div>
        </div>
      </div>
    );
  }

  if (!authUser) {
    return <LoginScreen onLogin={handleLogin} />;
  }

  return (
    <div className="min-h-screen bg-canvas">
      <Sidebar
        view={activeView}
        onNavigate={setView}
        session={session}
        job={job}
        user={authUser}
        onLogout={() => void handleLogout()}
        onChangePassword={() => setPasswordModalOpen(true)}
        onDisconnect={() => void handleDisconnect()}
        mobileOpen={sidebarOpen}
        onCloseMobile={() => setSidebarOpen(false)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((value) => !value)}
      />

      <div
        className={`flex min-h-screen flex-col gap-4 p-4 transition-[padding] duration-200 ${
          sidebarCollapsed ? 'lg:pl-[108px]' : 'lg:pl-[272px]'
        }`}
      >
        <Topbar
          title={meta.title}
          subtitle={subtitle}
          section={meta.section}
          crumb={meta.crumb}
          session={session}
          user={authUser}
          available={available}
          exporting={exporting}
          onMenu={() => setSidebarOpen(true)}
          onExport={(kind) => void handleExport(kind)}
        />

        <main className="w-full flex-1">
          {activeView === 'config' && isAdmin && (
            <ConfigPanel
              session={session}
              job={job}
              starting={starting}
              maxConcurrency={5}
              publicConfig={publicConfig}
              isAdmin={isAdmin}
              onConnect={handleConnect}
              onConnectDefaults={handleConnectDefaults}
              onStart={handleStart}
              onDisconnect={handleDisconnect}
            />
          )}

          {activeView === 'dashboard' && (
            <Dashboard
              session={session}
              job={job}
              conversations={conversations}
              refreshing={refreshing}
              starting={starting}
              retrying={retrying}
              isAdmin={isAdmin}
              onStart={() => handleStart(3)}
              onRetry={handleRetry}
              onRefresh={() => void refreshAll()}
              onOpenConversation={setSelectedId}
              onViewAll={() => setView('conversations')}
              onGoConfig={() => setView('config')}
            />
          )}

          {activeView === 'conversations' && (
            <ConversationsView
              session={session}
              job={job}
              conversations={conversations}
              refreshing={refreshing}
              starting={starting}
              isAdmin={isAdmin}
              onOpen={setSelectedId}
              onRefresh={() => void refreshAll()}
              onGoConfig={() => setView('config')}
              onStart={() => handleStart(3)}
            />
          )}

          {activeView === 'clients' && <ClientsView notify={notify} />}

          {activeView === 'users' && isAdmin && (
            <UsersView currentUser={authUser} notify={notify} />
          )}
        </main>

        <footer className="flex w-full flex-wrap items-center justify-between gap-2 text-[11px] text-[#5b6f86]">
          <span>Octopus · Tavus Transcript Extractor · Solo lectura sobre la API v2 de Tavus</span>
        </footer>
      </div>

      <TranscriptDrawer conversationId={selectedId} onClose={() => setSelectedId(null)} notify={notify} />
      {passwordModalOpen && (
        <ChangePasswordModal onClose={() => setPasswordModalOpen(false)} notify={notify} />
      )}
      <Toasts toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
