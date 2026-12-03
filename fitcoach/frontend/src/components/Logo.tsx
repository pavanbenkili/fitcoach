import { cn } from '@/lib/cn';

/** Three bars of different heights: the rhythm of a set. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn('h-9 w-9', className)} aria-hidden>
      <rect width="64" height="64" rx="16" className="fill-primary" />
      <rect x="14" y="30" width="8" height="20" rx="4" className="fill-on-primary" opacity="0.65" />
      <rect x="28" y="16" width="8" height="34" rx="4" className="fill-on-primary" />
      <rect x="42" y="24" width="8" height="26" rx="4" className="fill-on-primary" opacity="0.8" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark />
      <span className="font-display text-xl font-semibold tracking-tight">FitCoach</span>
    </span>
  );
}
