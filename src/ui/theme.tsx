/*
  theme.tsx: light and dark themes.

  The theme is an attribute on <html> (data-theme="light" | "dark"); tokens.css switches every
  color on it. An inline script in index.html sets it before React renders, so the page never
  flashes white: the choice kept in localStorage ("kalima.theme"), else the system setting.
  Until the user picks a theme, Kalima follows the system as it changes. The toggle (sun / moon)
  sits in the landing nav and in the sidebar footer.
*/
import { useSyncExternalStore } from 'react';
import { Moon, Sun } from 'lucide-react';
import { cx } from './components';

export type Theme = 'light' | 'dark';
const KEY = 'kalima.theme';

function stored(): Theme | null {
  try {
    const t = localStorage.getItem(KEY);
    return t === 'light' || t === 'dark' ? t : null;
  } catch {
    return null;
  }
}
const system = (): Theme => (typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
export const currentTheme = (): Theme => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');

const subs = new Set<() => void>();

export function applyTheme(t: Theme) {
  const root = document.documentElement;
  root.dataset.theme = t;
  root.style.colorScheme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#0B1422' : '#0A1628');
  subs.forEach((f) => f());
}

/** Called once at start: applies the theme and follows the system while no choice is stored. */
export function startTheme() {
  applyTheme(stored() ?? system());
  if (typeof matchMedia !== 'function') return;
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
    if (!stored()) applyTheme(system());
  });
}

export function setTheme(t: Theme) {
  try {
    localStorage.setItem(KEY, t);
  } catch {
    /* storage blocked: the choice lasts for this visit */
  }
  applyTheme(t);
}

export function useTheme(): Theme {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    currentTheme,
    () => 'light',
  );
}

/** Sun / moon button: switches between the light and the dark theme, and remembers it. */
export function ThemeToggle({ className, withLabel = false }: { className?: string; withLabel?: boolean }) {
  const theme = useTheme();
  const next: Theme = theme === 'dark' ? 'light' : 'dark';
  const label = next === 'dark' ? 'Dark theme' : 'Light theme';
  return (
    <button
      type="button"
      className={cx('theme-btn', className)}
      onClick={() => setTheme(next)}
      aria-label={`Switch to the ${next} theme`}
      data-tip={withLabel ? undefined : label}
      data-testid="theme-toggle"
    >
      {theme === 'dark' ? <Sun size={17} aria-hidden /> : <Moon size={17} aria-hidden />}
      {withLabel && <span>{label}</span>}
    </button>
  );
}

// ---------- Appearance in Settings: light, dark, or follow the system (N3) ----------
export type ThemeChoice = Theme | 'system';

export function setThemeChoice(c: ThemeChoice) {
  if (c !== 'system') return setTheme(c);
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* storage blocked */
  }
  applyTheme(system());
}

/** What the student picked: a theme, or the system's. */
export function useThemeChoice(): ThemeChoice {
  useTheme(); // re-render when the theme changes
  return stored() ?? 'system';
}
