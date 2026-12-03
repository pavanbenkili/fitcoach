'use client';

import { CalendarDays, Dumbbell, House, Sparkles, TrendingUp, User } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/cn';
import { Logo } from './Logo';
import { PageFade } from './PageFade';
import { ThemeToggle } from './ThemeToggle';

const NAV = [
  { href: '/dashboard', label: 'Home', icon: House },
  { href: '/plan', label: 'Plan', icon: CalendarDays },
  { href: '/exercises', label: 'Moves', icon: Dumbbell },
  { href: '/coach', label: 'Coach', icon: Sparkles },
  { href: '/progress', label: 'Stats', icon: TrendingUp },
  { href: '/profile', label: 'You', icon: User },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isActive = (href: string) => pathname === href || pathname.startsWith(href + '/');

  return (
    <div className="min-h-dvh lg:flex">
      <aside className="hidden border-r border-line/60 bg-surface px-3 py-5 lg:fixed lg:inset-y-0 lg:flex lg:w-56 lg:flex-col">
        <Link href="/dashboard" className="px-2" aria-label="FitCoach home">
          <Logo />
        </Link>
        <nav className="mt-8 flex flex-1 flex-col gap-0.5" aria-label="Main">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={isActive(href) ? 'page' : undefined}
              className={cn(
                'flex h-10 items-center gap-3 rounded-full px-3 text-sm font-medium transition',
                isActive(href) ? 'bg-primary-soft text-ink' : 'text-muted hover:bg-soft hover:text-ink',
              )}
            >
              <Icon className="h-4.5 w-4.5 h-[18px] w-[18px]" aria-hidden />
              {label}
            </Link>
          ))}
        </nav>
        <ThemeToggle compact className="mt-2 self-start" />
      </aside>

      <div className="min-w-0 flex-1 lg:pl-56">
        {/* Compact phone top bar — brand + theme only */}
        <header className="sticky top-0 z-30 flex h-11 items-center justify-between border-b border-line/50 bg-bg/90 px-3 backdrop-blur lg:hidden">
          <Link href="/dashboard" aria-label="FitCoach home" className="scale-90 origin-left">
            <Logo />
          </Link>
          <ThemeToggle compact />
        </header>

        <main className="mx-auto w-full max-w-4xl px-3 py-3 pb-[4.75rem] sm:px-5 sm:py-5 lg:px-8 lg:py-8 lg:pb-10">
          <PageFade>{children}</PageFade>
        </main>
      </div>

      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line/50 bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        <ul className="grid grid-cols-6">
          {NAV.map(({ href, label, icon: Icon }) => (
            <li key={href}>
              <Link
                href={href}
                aria-current={isActive(href) ? 'page' : undefined}
                aria-label={label}
                className={cn(
                  'flex h-14 flex-col items-center justify-center gap-0.5 text-[10px] font-semibold tracking-wide',
                  isActive(href) ? 'text-ink' : 'text-muted',
                )}
              >
                <span
                  className={cn(
                    'grid h-7 w-12 place-items-center rounded-full transition-colors duration-200',
                    isActive(href) && 'bg-primary-soft',
                  )}
                >
                  <Icon className="h-[18px] w-[18px]" aria-hidden />
                </span>
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
