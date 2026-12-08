import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LockKeyhole,
  X,
} from 'lucide-react';
import { changePassword } from '../api';

interface ChangePasswordModalProps {
  onClose: () => void;
  notify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

export function ChangePasswordModal({ onClose, notify }: ChangePasswordModalProps) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    if (newPassword.length < 8) {
      setError('La nueva contraseña debe tener al menos 8 caracteres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('La confirmacion no coincide con la nueva contraseña.');
      return;
    }
    if (!currentPassword) {
      setError('Ingresa tu contraseña actual.');
      return;
    }

    setLoading(true);
    try {
      await changePassword(currentPassword, newPassword);
      notify('success', 'Contraseña actualizada', 'Tu nueva contraseña ya esta activa.');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible cambiar la contraseña.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Cerrar"
        onClick={onClose}
        className="absolute inset-0 bg-slate-950/60 backdrop-blur-sm"
      />
      <div className="animate-fade-up relative w-full max-w-[430px] rounded-2xl border border-slate-200/80 bg-white p-6 shadow-float">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
          aria-label="Cerrar"
        >
          <X size={16} />
        </button>

        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-brand-100">
            <KeyRound size={19} />
          </span>
          <div>
            <h2 className="text-[17px] font-extrabold tracking-tight text-slate-900">
              Cambiar contraseña
            </h2>
            <p className="mt-0.5 text-[11.5px] leading-relaxed text-slate-500">
              Actualiza tu acceso personal a la aplicacion.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
          <PasswordField
            label="Contraseña actual"
            value={currentPassword}
            onChange={setCurrentPassword}
            show={showPasswords}
            autoComplete="current-password"
            disabled={loading}
          />
          <PasswordField
            label="Nueva contraseña"
            value={newPassword}
            onChange={setNewPassword}
            show={showPasswords}
            autoComplete="new-password"
            disabled={loading}
          />
          <PasswordField
            label="Confirmar nueva contraseña"
            value={confirmPassword}
            onChange={setConfirmPassword}
            show={showPasswords}
            autoComplete="new-password"
            disabled={loading}
          />

          <button
            type="button"
            onClick={() => setShowPasswords((value) => !value)}
            className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-slate-500 transition hover:text-slate-700"
          >
            {showPasswords ? <EyeOff size={12} /> : <Eye size={12} />}
            {showPasswords ? 'Ocultar contraseñas' : 'Mostrar contraseñas'}
          </button>

          {error && (
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3">
              <AlertCircle size={15} className="mt-0.5 shrink-0 text-rose-500" />
              <p className="text-[11.5px] leading-relaxed text-rose-700">{error}</p>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="inline-flex h-10 items-center justify-center rounded-xl border border-slate-200 px-4 text-[12px] font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loading || !currentPassword || !newPassword || !confirmPassword}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 text-[12px] font-semibold text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
              {loading ? 'Guardando...' : 'Guardar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function PasswordField({
  label,
  value,
  onChange,
  show,
  autoComplete,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  show: boolean;
  autoComplete: string;
  disabled: boolean;
}) {
  return (
    <div>
      <label className="mb-1.5 flex items-center gap-1.5 text-[11.5px] font-semibold text-slate-700">
        {label}
        <LockKeyhole size={11} className="text-slate-400" />
      </label>
      <input
        type={show ? 'text' : 'password'}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete={autoComplete}
        disabled={disabled}
        className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 text-[12.5px] text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-brand-400 focus:bg-white focus:ring-4 focus:ring-brand-100 disabled:opacity-60"
      />
    </div>
  );
}
