/*
  DevFonts.tsx: hidden page /dev/fonts comparing the three handwriting candidates for
  the Sheet (spec section 8) on the math a student actually writes.
*/
const FONTS = ['Caveat Full', 'Patrick Hand Full', 'Kalam Full'];
const SAMPLES = ['2x + 3 = 7', 'x² − 4 = 0', '√9 = 3', '→ x = 2', '2(x − 4) = 3x − 11', 'n² + n → O(n²)'];

export function DevFonts() {
  return (
    <main className="page">
      <style>{`
        @font-face { font-family: 'Caveat Full'; src: url('/fonts/Caveat-full.ttf'); font-weight: 400 700; }
        @font-face { font-family: 'Patrick Hand Full'; src: url('/fonts/PatrickHand-full.ttf'); }
        @font-face { font-family: 'Kalam Full'; src: url('/fonts/Kalam-full.ttf'); }
      `}</style>
      <h1 className="display page__title" style={{ marginBottom: 24 }}>Handwriting candidates</h1>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 20 }}>
        {FONTS.map((f) => (
          <div key={f} className="sheet-paper" style={{ padding: '12px 20px 20px 64px' }}>
            <div className="small" style={{ fontFamily: 'var(--font-ui)', height: 32, lineHeight: '32px', color: 'var(--ink-soft)' }}>
              {f.replace(' Full', '')}
            </div>
            {SAMPLES.map((s) => (
              <div key={s} style={{ fontFamily: `'${f}', cursive`, fontSize: 25, height: 32, lineHeight: '32px', color: 'var(--ink)', fontWeight: f.startsWith('Caveat') ? 500 : 400 }}>
                {s}
              </div>
            ))}
          </div>
        ))}
      </div>
    </main>
  );
}
