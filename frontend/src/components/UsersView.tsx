import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  AlertTriangle,
  Check,
  KeyRound,
  Loader2,
  Power,
  PowerOff,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  createAdminUser,
  fetchAdminUsers,
  resetAdminUserPassword,
  updateAdminUser,
} from '../api';
import type { AdminUser, AuthUser } from '../types';
import { formatDate } from '../lib/format';

interface UsersViewProps {
  currentUser: AuthUser;
  notify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

const EMPTY_FORM = { name: '', email: '', password: '', role: 'user' as 'admin' | 'user' };

export function UsersView({ currentUser, notify }: UsersViewProps) {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [resetTarget, setResetTarget] = useState<AdminUser | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetchAdminUsers();
      setUsers(response.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar los usuarios.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      await createAdminUser({
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
        role: form.role,
      });
      notify('success', 'Usuario creado', `${form.email.trim()} ya puede iniciar sesion.`);
      setForm(EMPTY_FORM);
      setShowCreate(false);
      await load();
    } catch (err) {
      notify('error', 'No se pudo crear el usuario', messageOf(err));
    } finally {
      setSaving(false);
    }
  }

  async function applyChange(
    user: AdminUser,
    input: { role?: 'admin' | 'user'; isActive?: boolean },
    successTitle: string,
  ) {
    setBusyId(user.id);
    try {
      const response = await updateAdminUser(user.id, input);
      setUsers((current) => current.map((item) => (item.id === response.user.id ? response.user : item)));
      notify('success', successTitle, `${response.user.email}`);
    } catch (err) {
      notify('error', 'No se pudo actualizar el usuario', messageOf(err));
      await load();
    } finally {
      setBusyId(null);
    }
  }

  async function handleResetPassword(event: FormEvent) {
    event.preventDefault();
    if (!resetTarget) return;
    setResetError(null);

    if (newPassword.length < 8) {
      setResetError('La contraseña debe tener al menos 8 caracteres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setResetError('La confirmacion no coincide.');
      return;
    }

    setResetting(true);
    try {
      await resetAdminUserPassword(resetTarget.id, newPassword);
      notify('success', 'Contraseña restablecida', resetTarget.email);
      setResetTarget(null);
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setResetError(messageOf(err));
    } finally {
      setResetting(false);
    }
  }

  const activeAdmins = users.filter((user) => user.role === 'admin' && user.isActive).length;

  return (
    <div className="animate-fade-up space-y-4">
      <section className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-panel sm:p-6">
        <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-brand-100/40 blur-3xl" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex gap-3.5">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-brand-100">
              <Users size={20} />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[17px] font-bold tracking-tight text-slate-900">
                  Usuarios y accesos
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-slate-500 ring-1 ring-inset ring-slate-200">
                  <ShieldCheck size={10} />
                  Solo administradores
                </span>
              </div>
              <p className="mt-1 max-w-xl text-[11.5px] leading-relaxed text-slate-500">
                Crea accesos, cambia roles y desactiva cuentas. Los administradores gestionan la
                conexion con Tavus y las sincronizaciones; los usuarios consultan, traducen y
                exportan.
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-400">
                <span>{users.length} usuarios</span>
                <span>{activeAdmins} administrador{activeAdmins === 1 ? '' : 'es'} activo{activeAdmins === 1 ? '' : 's'}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
              Actualizar
            </button>
            <button
              type="button"
              onClick={() => {
                setShowCreate((value) => !value);
                setForm(EMPTY_FORM);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand-600 px-3 text-[11px] font-semibold text-white transition hover:bg-brand-700"
            >
              {showCreate ? <X size={12} /> : <UserPlus size={12} />}
              {showCreate ? 'Cancelar' : 'Nuevo usuario'}
            </button>
          </div>
        </div>
      </section>

      {showCreate && (
        <section className="rounded-2xl border border-brand-200/70 bg-white p-5 shadow-panel">
          <h3 className="text-[13px] font-bold text-slate-900">Crear usuario</h3>
          <form onSubmit={handleCreate} className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Field label="Nombre">
              <input
                value={form.name}
                onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                placeholder="Nombre y apellido"
                className={inputClass}
              />
            </Field>
            <Field label="Correo electronico">
              <input
                type="email"
                value={form.email}
                onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
                placeholder="usuario@empresa.com"
                required
                className={inputClass}
              />
            </Field>
            <Field label="Contraseña inicial">
              <input
                type="password"
                value={form.password}
                onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))}
                placeholder="Minimo 8 caracteres"
                required
                minLength={8}
                className={inputClass}
              />
            </Field>
            <Field label="Rol">
              <select
                value={form.role}
                onChange={(event) =>
                  setForm((current) => ({ ...current, role: event.target.value as 'admin' | 'user' }))
                }
                className={inputClass}
              >
                <option value="user">Usuario</option>
                <option value="admin">Administrador</option>
              </select>
            </Field>
            <div className="sm:col-span-2 xl:col-span-4">
              <button
                type="submit"
                disabled={saving || !form.email.trim() || !form.password}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-[12px] font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
              >
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                {saving ? 'Creando...' : 'Crear usuario'}
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-panel">
        {error && (
          <div className="flex items-start gap-2.5 border-b border-rose-100 bg-rose-50 px-4 py-3 sm:px-5">
            <AlertTriangle size={15} className="mt-0.5 shrink-0 text-rose-500" />
            <p className="text-[11.5px] text-rose-700">{error}</p>
          </div>
        )}

        {loading && users.length === 0 ? (
          <div className="space-y-2 p-5">
            {[0, 1, 2, 3].map((index) => (
              <div key={index} className="skeleton h-12 w-full rounded-lg" />
            ))}
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[820px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/60 text-[9px] font-bold uppercase tracking-[0.08em] text-slate-400">
                    <th className="px-5 py-2.5">Usuario</th>
                    <th className="px-3 py-2.5">Rol</th>
                    <th className="px-3 py-2.5">Estado</th>
                    <th className="px-3 py-2.5">Ultimo acceso</th>
                    <th className="px-5 py-2.5 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((user) => (
                    <tr key={user.id} className="transition hover:bg-slate-50/60">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2.5">
                          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-[10px] font-bold text-slate-600">
                            {(user.name || user.email).slice(0, 2).toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-[11.5px] font-semibold text-slate-800">
                              {user.name || 'Sin nombre'}
                              {user.id === currentUser.id && (
                                <span className="ml-1.5 rounded bg-brand-50 px-1 py-0.5 text-[8.5px] font-bold uppercase text-brand-600">
                                  Tu
                                </span>
                              )}
                            </div>
                            <div className="truncate text-[10px] text-slate-400">{user.email}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <select
                          value={user.role}
                          disabled={busyId === user.id || user.id === currentUser.id}
                          onChange={(event) =>
                            void applyChange(
                              user,
                              { role: event.target.value as 'admin' | 'user' },
                              'Rol actualizado',
                            )
                          }
                          className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-[10.5px] font-semibold text-slate-700 outline-none focus:border-brand-300 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          <option value="user">Usuario</option>
                          <option value="admin">Administrador</option>
                        </select>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9.5px] font-bold ring-1 ring-inset ${
                            user.isActive
                              ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                              : 'bg-slate-100 text-slate-500 ring-slate-200'
                          }`}
                        >
                          {user.isActive ? 'Activo' : 'Inactivo'}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-[10.5px] text-slate-500">
                        {user.lastLoginAt ? formatDate(user.lastLoginAt) : 'Nunca'}
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <ActionButton
                            onClick={() => {
                              setResetTarget(user);
                              setNewPassword('');
                              setConfirmPassword('');
                              setResetError(null);
                            }}
                            icon={KeyRound}
                            label="Contraseña"
                          />
                          <ActionButton
                            onClick={() =>
                              void applyChange(
                                user,
                                { isActive: !user.isActive },
                                user.isActive ? 'Usuario desactivado' : 'Usuario activado',
                              )
                            }
                            disabled={busyId === user.id || user.id === currentUser.id}
                            icon={user.isActive ? PowerOff : Power}
                            label={user.isActive ? 'Desactivar' : 'Activar'}
                            tone={user.isActive ? 'rose' : 'emerald'}
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="space-y-2 p-3 md:hidden">
              {users.map((user) => (
                <div key={user.id} className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-[12px] font-semibold text-slate-800">
                        {user.name || 'Sin nombre'}
                      </div>
                      <div className="truncate text-[10px] text-slate-400">{user.email}</div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold ring-1 ring-inset ${
                        user.isActive
                          ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                          : 'bg-slate-100 text-slate-500 ring-slate-200'
                      }`}
                    >
                      {user.isActive ? 'Activo' : 'Inactivo'}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <select
                      value={user.role}
                      disabled={busyId === user.id || user.id === currentUser.id}
                      onChange={(event) =>
                        void applyChange(
                          user,
                          { role: event.target.value as 'admin' | 'user' },
                          'Rol actualizado',
                        )
                      }
                      className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-[10.5px] font-semibold text-slate-700 outline-none disabled:opacity-60"
                    >
                      <option value="user">Usuario</option>
                      <option value="admin">Administrador</option>
                    </select>
                    <ActionButton
                      onClick={() => {
                        setResetTarget(user);
                        setNewPassword('');
                        setConfirmPassword('');
                        setResetError(null);
                      }}
                      icon={KeyRound}
                      label="Contraseña"
                    />
                    <ActionButton
                      onClick={() =>
                        void applyChange(
                          user,
                          { isActive: !user.isActive },
                          user.isActive ? 'Usuario desactivado' : 'Usuario activado',
                        )
                      }
                      disabled={busyId === user.id || user.id === currentUser.id}
                      icon={user.isActive ? PowerOff : Power}
                      label={user.isActive ? 'Desactivar' : 'Activar'}
                      tone={user.isActive ? 'rose' : 'emerald'}
                    />
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      <p className="px-1 text-[10px] leading-relaxed text-slate-400">
        Los usuarios pueden cambiar su propia contraseña desde el panel lateral. El administrador
        puede restablecerla desde esta pantalla. Una cuenta desactivada no puede iniciar sesion y
        sus tokens dejan de funcionar.
      </p>

      {resetTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <button
            type="button"
            aria-label="Cerrar"
            onClick={() => setResetTarget(null)}
            className="absolute inset-0 bg-slate-950/60 backdrop-blur-sm"
          />
          <div className="animate-fade-up relative w-full max-w-[410px] rounded-2xl border border-slate-200/80 bg-white p-6 shadow-float">
            <button
              type="button"
              onClick={() => setResetTarget(null)}
              className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
              aria-label="Cerrar"
            >
              <X size={16} />
            </button>
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600 ring-1 ring-amber-100">
                <KeyRound size={18} />
              </span>
              <div>
                <h3 className="text-[15px] font-bold text-slate-900">Restablecer contraseña</h3>
                <p className="mt-0.5 text-[11px] text-slate-500">{resetTarget.email}</p>
              </div>
            </div>
            <form onSubmit={handleResetPassword} className="mt-4 space-y-3">
              <input
                type="password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                placeholder="Nueva contraseña (minimo 8)"
                minLength={8}
                className={inputClass}
              />
              <input
                type="password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                placeholder="Confirmar nueva contraseña"
                className={inputClass}
              />
              {resetError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-700">
                  {resetError}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="h-9 rounded-lg border border-slate-200 px-3 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={resetting}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {resetting ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                  Guardar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-400">
        {label}
      </span>
      {children}
    </label>
  );
}

function ActionButton({
  onClick,
  icon: Icon,
  label,
  disabled = false,
  tone = 'slate',
}: {
  onClick: () => void;
  icon: typeof KeyRound;
  label: string;
  disabled?: boolean;
  tone?: 'slate' | 'rose' | 'emerald';
}) {
  const toneClass =
    tone === 'rose'
      ? 'text-rose-600 hover:bg-rose-50'
      : tone === 'emerald'
        ? 'text-emerald-600 hover:bg-emerald-50'
        : 'text-slate-600 hover:bg-slate-100';

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2 text-[10px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${toneClass}`}
    >
      <Icon size={11} />
      {label}
    </button>
  );
}

const inputClass =
  'h-10 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 text-[12px] text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-brand-400 focus:bg-white focus:ring-4 focus:ring-brand-100';

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Ocurrio un error inesperado.';
}
