/*
  Logo.tsx: the Kalima mark B3 "Notebook board" (design/brand/).
  A night board with three notebook rings on top: the student's notebook and the teacher's
  board in one shape. Inside, a handwritten white k for Kalima and a short blue line for the
  tutor's next line. Drawn inline (32x32 viewBox) so it stays crisp at every size.
  On night backgrounds use `onNight`: the board turns white and the tutor's line stays blue.
*/
export function LogoMark({ size = 28, onNight = false, title }: { size?: number; onNight?: boolean; title?: string }) {
  // On night backgrounds the board turns white. Elsewhere the colors follow the theme (tokens.css):
  // in the dark theme the logo is the on-night variant.
  const board = onNight ? '#fff' : 'var(--logo-board)';
  const ink = onNight ? '#0A1628' : 'var(--logo-ink)';
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true} className="logo__mark">
      <rect x="4" y="6" width="24" height="23" rx="4" style={{ fill: board }} />
      <path d="M7.5 18h17M7.5 24.6h17" style={{ stroke: ink }} strokeOpacity={onNight ? 0.14 : 0.16} strokeWidth="1" />
      <path
        d="M10.5 11.5v13.1M10.5 18.6c2.6-.6 4.4-2.3 5.6-4.7M12.2 17.7c1.3 2 2.8 3.7 5 4.6"
        style={{ stroke: ink }}
        strokeWidth="2.2"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M19.2 24.4c1.7-.8 3.4-.9 5.5-.3" stroke="#1877F2" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      {[8.6, 14.6, 20.6].map((x) => (
        <rect key={x} x={x} y="2.6" width="2.8" height="6.6" rx="1.4" style={{ fill: ink, stroke: board }} strokeWidth="1.3" />
      ))}
    </svg>
  );
}

/** Mark + wordmark "Kalima" (Inter 700, 18 px, -0.3 px). */
export function Logo({ onNight = false, size = 28 }: { onNight?: boolean; size?: number }) {
  return (
    <span className={onNight ? 'logo logo--night' : 'logo'}>
      <LogoMark size={size} onNight={onNight} />
      <span className="logo__word" translate="no">
        Kalima
      </span>
    </span>
  );
}
