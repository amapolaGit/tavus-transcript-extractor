import { CheckCircle2, Clock3, XCircle } from 'lucide-react';

interface ClientStatusBadgeProps {
  value: string | null | undefined;
}

export function ClientStatusBadge({ value }: ClientStatusBadgeProps) {
  const raw = (value ?? '').trim();
  const normalized = raw.toLowerCase();

  const isOk = ['ok', 'success', 'sent', 'enviado', 'true', '1'].includes(normalized);
  const isFail = ['fail', 'failed', 'error', 'fallido', 'false', '0'].includes(normalized);

  if (!raw) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-50 px-2 py-0.5 text-[9.5px] font-semibold text-slate-400 ring-1 ring-inset ring-slate-200">
        <Clock3 size={9} />
        Pendiente
      </span>
    );
  }

  if (isOk) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[9.5px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
        <CheckCircle2 size={9} />
        Enviado
      </span>
    );
  }

  if (isFail) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[9.5px] font-semibold text-rose-700 ring-1 ring-inset ring-rose-200">
        <XCircle size={9} />
        Fallo
      </span>
    );
  }

  return (
    <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[9.5px] font-medium text-slate-600 ring-1 ring-inset ring-slate-200">
      {raw}
    </span>
  );
}
