import { cn } from '@/lib/cn';

const MAX_BAR_PX = 120;

/** Simple, dependency-free bar chart. The latest bar is highlighted. */
export function BarChart({
  data,
  label,
  format = (n) => String(n),
}: {
  data: { label: string; value: number }[];
  label: string;
  format?: (n: number) => string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const summary = data.map((d) => `${d.label}: ${format(d.value)}`).join(', ');
  return (
    <div role="img" aria-label={`${label}. ${summary}`} className="flex items-end gap-1.5 sm:gap-2.5">
      {data.map((d, i) => {
        const last = i === data.length - 1;
        const px = d.value ? Math.max(6, Math.round((d.value / max) * MAX_BAR_PX)) : 4;
        return (
          <div key={`${d.label}-${i}`} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1.5">
            <span className="num h-4 text-[11px] leading-4 text-muted sm:text-xs">{d.value ? format(d.value) : ''}</span>
            <div
              className={cn('w-full rounded-t-xl rounded-b-sm transition-[height] duration-500', last ? 'bg-primary' : d.value ? 'bg-primary/35' : 'bg-soft')}
              style={{ height: px }}
            />
            <span className="w-full truncate text-center text-[11px] text-muted sm:text-xs">{d.label}</span>
          </div>
        );
      })}
    </div>
  );
}
