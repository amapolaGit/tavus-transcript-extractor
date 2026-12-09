import { AudioLines } from 'lucide-react';

interface LogoProps {
  compact?: boolean;
}

export function Logo({ compact = false }: LogoProps) {
  return (
    <div className="flex items-center gap-3">
      <div className="relative grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-brand-400 via-brand-500 to-brand-700 shadow-lg shadow-brand-950/40 ring-1 ring-white/20">
        <AudioLines size={20} strokeWidth={2.3} className="text-white" />
      </div>
      {!compact && (
        <div className="leading-tight">
          <div className="flex items-baseline gap-1.5">
            <span className="text-[18px] font-bold tracking-tight text-white">Tavus</span>
            <span className="text-[18px] font-medium tracking-tight text-brand-200">Transcripts</span>
          </div>
          <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
            Extract &amp; export
          </div>
        </div>
      )}
    </div>
  );
}
