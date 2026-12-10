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

const TONES: Record<Tone, { dot: string; value: string }> = {
  brand: { dot: '#2f80d8', value: 'text-brand-900' },
  emerald: { dot: '#1e8e3e', value: 'text-brand-900' },
  amber: { dot: '#f5a700', value: 'text-brand-900' },
  sky: { dot: '#1fb6e8', value: 'text-brand-900' },
  rose: { dot: '#c62828', value: 'text-brand-900' },
  slate: { dot: '#5b6f86', value: 'text-brand-900' },
};

export function StatCard({ label, value, hint, tone, highlight = false }: StatCardProps) {
  const styles = TONES[tone];

  return (
    <article
      className={`min-h-[150px] rounded-2xl border bg-white p-4 transition duration-200 hover:shadow-panel ${
        highlight ? 'border-brand-300' : 'border-line'
      }`}
    >
      <header className="flex items-start justify-between gap-2">
        <h3 className="text-[12.5px] font-bold leading-snug text-[#33506f]">{label}</h3>
        <span
          className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: styles.dot }}
          aria-hidden
        />
      </header>
      <p className={`mb-2 mt-0.5 text-[30px] font-extrabold leading-tight tracking-tight ${styles.value}`}>
        {value}
      </p>
      <p className="text-[12.5px] leading-relaxed text-[#4f6480]">{hint}</p>
    </article>
  );
}
