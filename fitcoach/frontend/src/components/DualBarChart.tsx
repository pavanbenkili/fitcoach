import { cn } from '@/lib/cn';

const MAX_BAR_PX = 110;

/** Side-by-side bars for target vs actual (e.g. reps). */
export function DualBarChart({
  data,
  label,
}: {
  data: { label: string; target: number; actual: number; name?: string }[];
  label: string;
}) {
  const max = Math.max(1, ...data.flatMap((d) => [d.target, d.actual]));
  const summary = data.map((d) => `${d.label}: target ${d.target}, actual ${d.actual}`).join('. ');

  return (
    <div role="img" aria-label={`${label}. ${summary}`}>
      <div className="mb-3 flex items-center gap-4 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-primary/35" aria-hidden /> Target
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-primary" aria-hidden /> Actual
        </span>
      </div>
      <div className="flex items-end gap-2 sm:gap-3">
        {data.map((d, i) => {
          const tPx = d.target ? Math.max(6, Math.round((d.target / max) * MAX_BAR_PX)) : 4;
          const aPx = d.actual ? Math.max(6, Math.round((d.actual / max) * MAX_BAR_PX)) : 4;
          return (
            <div key={`${d.label}-${i}`} className="flex min-w-0 flex-1 flex-col items-center gap-1.5" title={d.name}>
              <div className="num flex h-4 items-end gap-0.5 text-[10px] leading-none text-muted sm:text-[11px]">
                <span>{d.target || ''}</span>
                <span className="opacity-40">/</span>
                <span className="text-ink">{d.actual || ''}</span>
              </div>
              <div className="flex w-full items-end justify-center gap-0.5 sm:gap-1">
                <div
                  className={cn('w-[42%] rounded-t-md rounded-b-sm transition-[height] duration-500', d.target ? 'bg-primary/35' : 'bg-soft')}
                  style={{ height: tPx }}
                />
                <div
                  className={cn('w-[42%] rounded-t-md rounded-b-sm transition-[height] duration-500', d.actual ? 'bg-primary' : 'bg-soft')}
                  style={{ height: aPx }}
                />
              </div>
              <span className="w-full truncate text-center text-[10px] text-muted sm:text-xs">{d.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
