import type { ReactNode } from 'react';

type BadgeTone = 'blue' | 'navy' | 'green' | 'amber' | 'red' | 'slate';

const toneMap: Record<BadgeTone, string> = {
  blue: 'bg-[#E0F5EC] text-[#0D3B2E] border-[#BCE5D3]',
  navy: 'bg-[#0D3B2E] text-white border-[#0D3B2E]',
  green: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  amber: 'bg-amber-50 text-amber-800 border-amber-200',
  red: 'bg-rose-50 text-rose-700 border-rose-200',
  slate: 'bg-slate-100 text-slate-600 border-slate-200',
};

export function Badge({
  tone = 'blue',
  children,
  className = '',
  dot = false,
}: {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
  dot?: boolean;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-tight ${toneMap[tone]} ${className}`}
    >
      {dot && (
        <span
          className={`h-1.5 w-1.5 rounded-full ${
            tone === 'green'
              ? 'bg-emerald-500'
              : tone === 'amber'
                ? 'bg-amber-500'
                : tone === 'red'
                  ? 'bg-rose-500'
                  : tone === 'blue'
                    ? 'bg-[#0D3B2E]'
                    : tone === 'navy'
                      ? 'bg-white'
                      : 'bg-slate-400'
          }`}
        />
      )}
      {children}
    </span>
  );
}
