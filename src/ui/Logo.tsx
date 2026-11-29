/*
  Logo.tsx: placeholder mark (a pen nib) and wordmark until the real logo lands in
  public/brand/. Drawn inline so it inherits the ink color and stays crisp.
*/
export function LogoMark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <rect width="64" height="64" rx="15" fill="var(--ink)" />
      <path d="M32 10 L46 30 Q46 42 32 54 Q18 42 18 30 Z" fill="var(--paper)" />
      <path d="M32 31 L32 50" stroke="var(--ink)" strokeWidth="3" strokeLinecap="round" />
      <circle cx="32" cy="29" r="4.2" fill="var(--ember)" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="logo">
      <LogoMark />
      <span className="logo__word">Kalima</span>
    </span>
  );
}
