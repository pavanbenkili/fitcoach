export type ThemeMode = 'light' | 'dark';

const KEY = 'fitcoach_theme';

export function getThemeMode(): ThemeMode {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'dark' || v === 'light') return v;
    // Migrate legacy "system" / missing → match device once, then persist as explicit mode.
    const dark = typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
    return dark ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

/** Apply theme to the document and save to localStorage (local wins until login syncs DB). */
export function applyTheme(mode: ThemeMode) {
  try {
    localStorage.setItem(KEY, mode);
  } catch {}
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', mode);
  }
}

export function isDarkTheme(mode: ThemeMode = getThemeMode()) {
  return mode === 'dark';
}
