import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import type { ToastMessage } from '../types';

interface ToastsProps {
  toasts: ToastMessage[];
  onDismiss: (id: number) => void;
}

const STYLES = {
  success: {
    icon: CheckCircle2,
    iconClass: 'bg-emerald-50 text-emerald-600',
    border: 'border-emerald-200/80',
    bar: 'bg-emerald-500',
  },
  error: {
    icon: AlertCircle,
    iconClass: 'bg-rose-50 text-rose-600',
    border: 'border-rose-200/80',
    bar: 'bg-rose-500',
  },
  info: {
    icon: Info,
    iconClass: 'bg-sky-50 text-sky-600',
    border: 'border-sky-200/80',
    bar: 'bg-sky-500',
  },
} as const;

export function Toasts({ toasts, onDismiss }: ToastsProps) {
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-40 flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2 sm:bottom-5 sm:right-5">
      {toasts.map((toast) => {
        const style = STYLES[toast.type];
        const Icon = style.icon;
        return (
          <div
            key={toast.id}
            className={`animate-toast-in pointer-events-auto relative overflow-hidden rounded-xl border bg-white p-3.5 pr-10 shadow-float ${style.border}`}
          >
            <span className={`absolute inset-y-0 left-0 w-1 ${style.bar}`} />
            <div className="flex items-start gap-2.5 pl-1">
              <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg ${style.iconClass}`}>
                <Icon size={14} />
              </span>
              <div className="min-w-0 pt-0.5">
                <div className="text-[11.5px] font-bold text-slate-900">{toast.title}</div>
                {toast.message && (
                  <p className="mt-0.5 text-[10.5px] leading-relaxed text-slate-500">{toast.message}</p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-md text-slate-300 transition hover:bg-slate-100 hover:text-slate-600"
              aria-label="Cerrar notificacion"
            >
              <X size={12} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
