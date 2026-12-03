'use client';

import { usePathname } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { closeAllNumberPickers } from './CircularRepPicker';

/** Soft enter animation on each route so screens do not pop in. */
export function PageFade({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  useEffect(() => {
    closeAllNumberPickers();
  }, [pathname]);
  return (
    <div key={pathname} className="flow-in">
      {children}
    </div>
  );
}
