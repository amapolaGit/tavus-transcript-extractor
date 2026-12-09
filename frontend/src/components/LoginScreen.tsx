import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Database,
  Eye,
  EyeOff,
  Loader2,
  LockKeyhole,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { Logo } from './Logo';

interface LoginScreenProps {
  onLogin: (email: string, password: string) => Promise<void>;
}

export function LoginScreen({ onLogin }: LoginScreenProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setError('Ingresa tu correo electronico.');
      return;
    }
    if (!password) {
      setError('Ingresa tu contraseña.');
      return;
    }

    setLoading(true);
    try {
      await onLogin(cleanEmail, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible iniciar sesion.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid min-h-screen bg-[#0b1220] lg:grid-cols-[1.1fr_minmax(0,1fr)]">
      <div className="relative hidden flex-col justify-between overflow-hidden p-12 lg:flex">
        <div className="pointer-events-none absolute -left-24 -top-24 h-96 w-96 rounded-full bg-brand-600/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -right-20 h-96 w-96 rounded-full bg-cyan-500/10 blur-3xl" />
        <div className="relative">
          <Logo />
        </div>

        <div className="relative max-w-md">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-brand-200 ring-1 ring-white/10">
            <ShieldCheck size={12} />
            Acceso seguro
          </span>
          <h1 className="mt-5 text-[35px] font-extrabold leading-tight tracking-tight text-white">
            Tu historial de conversaciones, siempre disponible.
          </h1>
          <p className="mt-3 text-[14px] leading-relaxed text-slate-400">
            Inicia sesion para revisar las transcripciones, la percepcion de Tavus y los datos de
            clientes desde cualquier lugar.
          </p>
          <div className="mt-8 grid gap-2.5 text-[12.5px] text-slate-400">
            <span className="flex items-center gap-2">
              <Database size={13} className="text-emerald-400" />
              Sincronizacion incremental guardada en MySQL
            </span>
            <span className="flex items-center gap-2">
              <ShieldCheck size={13} className="text-emerald-400" />
              Solo se consultan conversaciones nuevas o actualizadas
            </span>
          </div>
        </div>

        <div className="relative text-[11px] uppercase tracking-[0.16em] text-slate-600">
          Tavus Transcripts · Extract &amp; export
        </div>
      </div>

      <div className="flex items-center justify-center bg-canvas px-5 py-10 sm:px-8">
        <div className="animate-fade-up w-full max-w-[420px]">
          <div className="mb-6 flex justify-center lg:hidden">
            <div className="rounded-2xl bg-[#0b1220] px-5 py-4 shadow-lg">
              <Logo />
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-panel sm:p-8">
            <div className="text-center">
              <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-600 ring-1 ring-brand-100">
                <LockKeyhole size={22} />
              </div>
              <h2 className="mt-4 text-[22px] font-extrabold tracking-tight text-slate-900">
                Iniciar sesion
              </h2>
              <p className="mt-1 text-[13px] text-slate-500">
                Ingresa con tu correo y contraseña para continuar.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-slate-700"
                >
                  Correo electronico
                  <Mail size={12} className="text-slate-400" />
                </label>
                <div className="relative">
                  <Mail
                    size={16}
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    id="login-email"
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="tu@empresa.com"
                    autoComplete="email"
                    spellCheck={false}
                    disabled={loading}
                    className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-10 pr-4 text-[14px] text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-brand-400 focus:bg-white focus:ring-4 focus:ring-brand-100 disabled:opacity-60"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-slate-700"
                >
                  Contraseña
                  <LockKeyhole size={12} className="text-slate-400" />
                </label>
                <div className="relative">
                  <LockKeyhole
                    size={16}
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="Tu contraseña"
                    autoComplete="current-password"
                    disabled={loading}
                    className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-10 pr-11 text-[14px] text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-brand-400 focus:bg-white focus:ring-4 focus:ring-brand-100 disabled:opacity-60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                    aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              {error && (
                <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3">
                  <AlertCircle size={15} className="mt-0.5 shrink-0 text-rose-500" />
                  <p className="text-[12.5px] leading-relaxed text-rose-700">{error}</p>
                </div>
              )}

              <button
                type="submit"
                disabled={loading || !email.trim() || !password}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-5 text-[14px] font-semibold text-white shadow-lg shadow-brand-900/15 transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loading ? <Loader2 size={16} className="animate-spin" /> : <ArrowRight size={16} />}
                {loading ? 'Verificando...' : 'Entrar'}
              </button>
            </form>

            <p className="mt-5 text-center text-[11.5px] leading-relaxed text-slate-400">
              Acceso restringido. Si no tienes cuenta, solicita acceso al administrador.
            </p>
          </div>

          <p className="mt-4 text-center text-[11px] text-slate-400">
            La sesion se mantiene en este navegador. El token expira automaticamente.
          </p>
        </div>
      </div>
    </div>
  );
}
