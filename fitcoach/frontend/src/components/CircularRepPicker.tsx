'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/cn';

interface Props {
  value: number | null;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  step?: number;
  maxTicks?: number;
  disabled?: boolean;
  unit?: string;
  decimals?: number;
  className?: string;
  'aria-label'?: string;
}

const openClosers = new Set<() => void>();

/** Close every open number dial (call when opening full-screen sheets). */
export function closeAllNumberPickers() {
  for (const close of [...openClosers]) {
    try {
      close();
    } catch {
      /* ignore */
    }
  }
  openClosers.clear();
}

function roundTo(n: number, decimals: number) {
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}

function buildNumbers(
  min: number,
  max: number,
  step: number,
  maxTicks: number,
  value: number | null,
  decimals: number,
): number[] {
  const out: number[] = [];
  for (let n = min; n <= max + step / 1000; n = roundTo(n + step, decimals)) {
    out.push(roundTo(n, decimals));
    if (out.length >= maxTicks) break;
  }
  if (value != null && Number.isFinite(value) && value >= 0 && !out.includes(roundTo(value, decimals))) {
    if (out.length >= maxTicks) out[out.length - 1] = roundTo(value, decimals);
    else out.push(roundTo(value, decimals));
    out.sort((a, b) => a - b);
  }
  return out;
}

function formatNum(n: number, decimals: number) {
  if (decimals <= 0) return String(Math.round(n));
  const s = roundTo(n, decimals).toFixed(decimals);
  return s.replace(/\.?0+$/, '') || '0';
}

interface Anchor {
  top: number;
  left: number;
  place: 'above' | 'below';
}

/**
 * Click the number to open a compact dial near the field (above plan/start sheets).
 * Pick a ring value, or tap “+”, type, then tap the centre. Tap outside / Esc to close.
 */
export function CircularRepPicker({
  value,
  onChange,
  min = 5,
  max = 30,
  step = 5,
  maxTicks = 6,
  disabled = false,
  unit = 'reps',
  decimals = 0,
  className,
  'aria-label': ariaLabel,
}: Props) {
  const listId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeSelf = useRef<() => void>(() => {});
  const customDraftRef = useRef('');
  const openRef = useRef(false);
  const dialSize = 136;

  const [open, setOpen] = useState(false);
  const [customMode, setCustomMode] = useState(false);
  const [customDraft, setCustomDraft] = useState('');
  const [mounted, setMounted] = useState(false);
  const [anchor, setAnchor] = useState<Anchor | null>(null);

  customDraftRef.current = customDraft;
  openRef.current = open;

  const numbers = buildNumbers(min, max, step, maxTicks, value, decimals);
  const slots = numbers.length + 1;
  const radius = 48;

  const forceClose = () => {
    openRef.current = false;
    setOpen(false);
    setCustomMode(false);
    setCustomDraft('');
    setAnchor(null);
    openClosers.delete(closeSelf.current);
  };

  closeSelf.current = forceClose;

  const updateAnchor = () => {
    const el = triggerRef.current;
    if (!el) return false;
    const r = el.getBoundingClientRect();
    // Trigger scrolled far off-screen — close instead of floating orphaned.
    if (r.bottom < 8 || r.top > window.innerHeight - 8) {
      forceClose();
      return false;
    }
    const gap = 12;
    const spaceAbove = r.top;
    const spaceBelow = window.innerHeight - r.bottom;
    const place: 'above' | 'below' =
      spaceAbove >= dialSize + gap + 16 || spaceAbove > spaceBelow ? 'above' : 'below';

    let left = r.left + r.width / 2;
    const half = dialSize / 2;
    left = Math.min(window.innerWidth - half - 10, Math.max(half + 10, left));

    const top =
      place === 'above' ? r.top - gap - dialSize / 2 : r.bottom + gap + dialSize / 2;

    setAnchor({ top, left, place });
    return true;
  };

  const show = () => {
    if (disabled) return;
    // Close any other dial, then open this one.
    for (const close of [...openClosers]) {
      if (close !== closeSelf.current) {
        try {
          close();
        } catch {
          /* ignore */
        }
        openClosers.delete(close);
      }
    }
    openClosers.add(closeSelf.current);
    if (!updateAnchor()) return;
    openRef.current = true;
    setOpen(true);
  };

  const pick = (n: number) => {
    const clamped = roundTo(Math.min(max * 2, Math.max(decimals > 0 ? 0 : 1, n)), decimals);
    if (clamped < (decimals > 0 ? 0 : 1)) return;
    onChange(clamped);
    forceClose();
  };

  const commitCustom = () => {
    const raw = customDraftRef.current.replace(',', '.');
    const n = decimals > 0 ? parseFloat(raw) : parseInt(raw.replace(/\D/g, ''), 10);
    if (!Number.isFinite(n) || n < (decimals > 0 ? 0 : 1)) return;
    pick(n);
  };

  useEffect(() => {
    setMounted(true);
    return () => {
      forceClose();
    };
  }, []);

  useEffect(() => {
    if (disabled && openRef.current) forceClose();
  }, [disabled]);

  useLayoutEffect(() => {
    if (!open) return;
    updateAnchor();
    const onReposition = () => updateAnchor();
    window.addEventListener('resize', onReposition);
    // Follow the field while scrolling — do not dismiss (that made it feel broken).
    window.addEventListener('scroll', onReposition, true);
    return () => {
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        forceClose();
        return;
      }
      if (!customMode) return;
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        setCustomDraft((d) => (d + e.key).slice(0, decimals > 0 ? 6 : 3));
        return;
      }
      if ((e.key === '.' || e.key === ',') && decimals > 0) {
        e.preventDefault();
        setCustomDraft((d) => (d.includes('.') ? d : `${d || '0'}.`));
        return;
      }
      if (e.key === 'Backspace') {
        e.preventDefault();
        setCustomDraft((d) => d.slice(0, -1));
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        commitCustom();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, customMode, decimals]);

  const display = (n: number | null) => (n == null ? '—' : formatNum(n, decimals));

  const dial =
    mounted &&
    open &&
    !disabled &&
    anchor &&
    createPortal(
      // Above plan/start sheets (z-200) so the dial is always visible.
      <div className="fixed inset-0 z-[300]" role="presentation">
        <button
          type="button"
          aria-label="Close picker"
          className="absolute inset-0 cursor-default bg-transparent"
          onClick={forceClose}
        />
        <div
          id={listId}
          role="dialog"
          aria-label={`Pick ${unit}`}
          className="absolute"
          style={{
            width: dialSize,
            height: dialSize,
            top: anchor.top,
            left: anchor.left,
            transform: 'translate(-50%, -50%)',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div
            aria-hidden
            className="pointer-events-none absolute inset-[-14%] rounded-full opacity-60 blur-xl"
            style={{
              background:
                'radial-gradient(circle, rgb(var(--primary) / 0.3) 0%, rgb(var(--primary) / 0.06) 50%, transparent 70%)',
            }}
          />

          <div
            className="relative h-full w-full rounded-full shadow-[0_12px_36px_-8px_rgb(var(--ink)/0.3),0_0_0_1px_rgb(var(--line)/0.55)]"
            style={{
              background: 'linear-gradient(160deg, rgb(var(--surface)) 0%, rgb(var(--soft)) 100%)',
            }}
          >
            <div
              aria-hidden
              className="absolute inset-[18%] rounded-full ring-1 ring-line/40"
              style={{
                background:
                  'radial-gradient(circle at 35% 30%, rgb(var(--surface)) 0%, rgb(var(--soft) / 0.9) 70%)',
              }}
            />

            <div className="absolute inset-0 grid place-items-center">
              {customMode ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    commitCustom();
                  }}
                  className="grid h-11 w-11 place-items-center rounded-full bg-primary text-on-primary shadow-md ring-2 ring-primary/25 transition active:scale-95"
                  aria-label={`Confirm custom ${unit}`}
                  title="Tap centre to confirm"
                >
                  <span className="num text-base font-semibold leading-none">{customDraft || '?'}</span>
                  <span className="mt-0.5 text-[8px] font-semibold uppercase tracking-wide opacity-80">
                    {customDraft ? 'ok' : 'type'}
                  </span>
                </button>
              ) : (
                <div className="pointer-events-none grid h-10 w-10 place-items-center rounded-full bg-primary text-on-primary shadow-sm">
                  <span className="num text-sm font-semibold leading-none">{display(value)}</span>
                  <span className="mt-0.5 text-[8px] font-semibold uppercase tracking-wide opacity-80">{unit}</span>
                </div>
              )}
            </div>

            {numbers.map((n, i) => {
              const angle = (i / slots) * Math.PI * 2 - Math.PI / 2;
              const x = Math.cos(angle) * radius;
              const y = Math.sin(angle) * radius;
              const selected = value != null && roundTo(value, decimals) === n;
              return (
                <button
                  key={`${n}-${i}`}
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    pick(n);
                  }}
                  aria-label={`${n} ${unit}`}
                  aria-pressed={selected}
                  className={cn(
                    'num absolute grid h-7 w-7 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full text-[11px] font-semibold',
                    'shadow-sm ring-1 transition duration-150',
                    'hover:scale-110 hover:bg-primary hover:text-on-primary',
                    selected
                      ? 'bg-primary text-on-primary ring-primary/50'
                      : 'bg-surface/95 text-ink ring-line/50',
                  )}
                  style={{
                    left: `calc(50% + ${x}px)`,
                    top: `calc(50% + ${y}px)`,
                  }}
                >
                  {formatNum(n, decimals)}
                </button>
              );
            })}

            {(() => {
              const i = numbers.length;
              const angle = (i / slots) * Math.PI * 2 - Math.PI / 2;
              const x = Math.cos(angle) * radius;
              const y = Math.sin(angle) * radius;
              return (
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setCustomMode(true);
                    setCustomDraft(
                      value != null && !numbers.includes(roundTo(value, decimals))
                        ? formatNum(value, decimals)
                        : '',
                    );
                  }}
                  aria-label={`Enter custom ${unit}`}
                  className={cn(
                    'absolute grid h-7 w-7 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full text-sm font-bold',
                    'shadow-sm ring-1 transition hover:scale-110',
                    customMode
                      ? 'bg-accent text-ink ring-accent/40'
                      : 'bg-surface/95 text-ink ring-line/50 hover:bg-primary hover:text-on-primary',
                  )}
                  style={{
                    left: `calc(50% + ${x}px)`,
                    top: `calc(50% + ${y}px)`,
                  }}
                >
                  +
                </button>
              );
            })()}
          </div>

          {customMode && (
            <p
              className={cn(
                'absolute left-1/2 w-max max-w-[11rem] -translate-x-1/2 rounded-full bg-ink/85 px-3 py-1 text-center text-[10px] font-medium text-white shadow-md',
                anchor.place === 'above' ? 'top-full mt-2' : 'bottom-full mb-2',
              )}
            >
              Type, then tap centre
            </p>
          )}
        </div>
      </div>,
      document.body,
    );

  return (
    <div className={cn('relative', disabled && 'pointer-events-none', className)}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-controls={listId}
        aria-expanded={open}
        aria-label={ariaLabel ?? `Select ${unit}`}
        disabled={disabled}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (open) forceClose();
          else show();
        }}
        className={cn(
          'num grid h-9 w-12 place-items-center rounded-xl bg-surface text-sm font-semibold ring-1 ring-line/70 sm:h-10 sm:w-14 sm:text-[15px]',
          'transition duration-200 ease-out',
          open && 'scale-105 ring-primary shadow-[0_0_0_3px_rgb(var(--primary)/0.18)]',
          disabled && 'bg-transparent ring-0',
        )}
      >
        {display(value)}
      </button>
      {dial}
    </div>
  );
}
