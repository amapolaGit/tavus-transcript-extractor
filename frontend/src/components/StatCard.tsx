import type { LucideIcon } from 'lucide-react';

type Tone = 'brand' | 'emerald' | 'amber' | 'sky' | 'rose' | 'slate';

interface StatCardProps {
  icon: LucideIcon;
  label: string;
  value: string | number;
  hint: string;
  tone: Tone;
  highlight?: boolean;
}

const TONES: Record<Tone, { icon: string; value: string; bar: string }> = {
  brand: { icon: 'bg-brand-50 text-brand-600 ring-brand-100', value: 'text-slate-900', bar: 'bg-brand-500' },
  emerald: {
    icon: 'bg-emerald-50 text-emerald-600 ring-emerald-100',
    value: 'text-emerald-700',
    bar: 'bg-emerald-500',
  },
  amber: { icon: 'bg-amber-50 text-amber-600 ring-amber-100', value: 'text-amber-700', bar: 'bg-amber-500' },
  sky: { icon: 'bg-sky-50 text-sky-600 ring-sky-100', value: 'text-sky-700', bar: 'bg-sky-500' },
  rose: { icon: 'bg-rose-50 text-rose-600 ring-rose-100', value: 'text-rose-700', bar: 'bg-rose-500' },
  slate: { icon: 'bg-slate-100 text-slate-500 ring-slate-200', value: 'text-slate-900', bar: 'bg-slate-400' },
};

export function StatCard({ icon: Icon, label, value, hint, tone, highlight = false }: StatCardProps) {
  const styles = TONES[tone];

  return (
    <div
      className={`group relative overflow-hidden rounded-2xl border bg-white p-4 shadow-panel transition duration-200 hover:-translate-y-0.5 hover:shadow-md ${
        highlight ? 'border-brand-200/80' : 'border-slate-200/80'
      }`}
    >
      <span className={`absolute inset-x-0 top-0 h-0.5 ${styles.bar} opacity-70`} />
      <div className="flex items-center justify-between">
        <span className={`grid h-8 w-8 place-items-center rounded-lg ring-1 ${styles.icon}`}>
          <Icon size={15} strokeWidth={2} />
        </span>
      </div>
      <div className={`mt-3 text-[26px] font-extrabold leading-none tracking-tight ${styles.value}`}>{value}</div>
      <div className="mt-1.5 text-[11.5px] font-semibold text-slate-700">{label}</div>
      <div className="mt-0.5 text-[10px] leading-relaxed text-slate-400">{hint}</div>
    </div>
  );
}
