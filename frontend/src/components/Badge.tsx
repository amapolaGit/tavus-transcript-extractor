import type { ExtractionStatus } from '../types';
import { STATUS_META, tavusStatusLabel } from '../lib/format';

interface ExtractionBadgeProps {
  status: ExtractionStatus;
  withDot?: boolean;
  size?: 'sm' | 'md';
}

export function ExtractionBadge({ status, withDot = true, size = 'sm' }: ExtractionBadgeProps) {
  const meta = STATUS_META[status];
  const sizeClass = size === 'md' ? 'px-2.5 py-1 text-[11px]' : 'px-2 py-0.5 text-[10px]';
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-semibold ring-1 ring-inset ${sizeClass} ${meta.badge}`}
    >
      {withDot && <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />}
      {meta.label}
    </span>
  );
}

export function TavusStatusBadge({
  status,
  size = 'sm',
}: {
  status: string;
  size?: 'sm' | 'md';
}) {
  const normalized = status.toLowerCase();
  const classes =
    normalized === 'active'
      ? 'bg-sky-50 text-sky-700 ring-sky-200'
      : normalized === 'ended'
        ? 'bg-slate-100 text-slate-600 ring-slate-200'
        : normalized === 'error' || normalized === 'failed'
          ? 'bg-rose-50 text-rose-700 ring-rose-200'
          : 'bg-slate-100 text-slate-600 ring-slate-200';
  const sizeClass = size === 'md' ? 'px-2 py-1 text-[11px]' : 'px-1.5 py-0.5 text-[10px]';

  return (
    <span
      className={`inline-flex items-center rounded-md font-medium ring-1 ring-inset ${sizeClass} ${classes}`}
    >
      {tavusStatusLabel(status)}
    </span>
  );
}
