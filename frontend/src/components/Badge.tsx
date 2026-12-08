import type { ExtractionStatus } from '../types';
import { STATUS_META, tavusStatusLabel } from '../lib/format';

interface ExtractionBadgeProps {
  status: ExtractionStatus;
  withDot?: boolean;
}

export function ExtractionBadge({ status, withDot = true }: ExtractionBadgeProps) {
  const meta = STATUS_META[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${meta.badge}`}
    >
      {withDot && <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />}
      {meta.label}
    </span>
  );
}

export function TavusStatusBadge({ status }: { status: string }) {
  const normalized = status.toLowerCase();
  const classes =
    normalized === 'active'
      ? 'bg-sky-50 text-sky-700 ring-sky-200'
      : normalized === 'ended'
        ? 'bg-slate-100 text-slate-600 ring-slate-200'
        : normalized === 'error' || normalized === 'failed'
          ? 'bg-rose-50 text-rose-700 ring-rose-200'
          : 'bg-slate-100 text-slate-600 ring-slate-200';

  return (
    <span className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-medium ring-1 ring-inset ${classes}`}>
      {tavusStatusLabel(status)}
    </span>
  );
}
