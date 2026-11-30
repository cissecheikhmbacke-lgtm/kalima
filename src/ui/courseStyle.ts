/*
  courseStyle.ts: the small tile that stands for a course in the sidebar, on the course page
  and in recents (design section 4): a short glyph in the course color.
  Classes carry no subject field, so the subject is guessed from the class name. Unknown
  subjects get the first letter of the name on the blue tile; every class still looks distinct.
*/
export type TileColor = 'blue' | 'night' | 'sky' | 'amber' | 'green';

export const TILE_HEX: Record<TileColor, string> = {
  blue: '#1877F2',
  night: '#0A1628',
  sky: '#0EA5E9',
  amber: '#F59E0B',
  green: '#16A34A',
};

const RULES: { test: RegExp; glyph: string; color: TileColor }[] = [
  { test: /geometr|triangle|pythag|trigono/i, glyph: '△', color: 'sky' },
  { test: /algorithm|program|comput|code|python/i, glyph: '{ }', color: 'night' },
  { test: /physic|mechanic/i, glyph: 'F', color: 'amber' },
  { test: /probab|statist/i, glyph: '%', color: 'green' },
  { test: /chemi/i, glyph: 'H₂', color: 'green' },
  { test: /algebra|equation|math|calcul/i, glyph: 'x²', color: 'blue' },
];

export type CourseLook = { glyph: string; color: TileColor; hex: string };

export function courseLook(name: string): CourseLook {
  const r = RULES.find((x) => x.test.test(name));
  if (r) return { glyph: r.glyph, color: r.color, hex: TILE_HEX[r.color] };
  const letter = (name.trim()[0] ?? 'K').toUpperCase();
  return { glyph: letter, color: 'blue', hex: TILE_HEX.blue };
}

/** "Algebra 1 · Period 3" → "Algebra 1": the sidebar shows the course name without the period. */
export function shortCourseName(name: string): string {
  return name.split('·')[0].replace(/\(demo\)/i, '').trim() || name;
}

/** "Ms. Diallo" → "MD" style initials for avatars. */
export function initials(name: string): string {
  const parts = name.replace(/^(Mr|Mrs|Ms|Dr|Prof)\.?\s+/i, '').split(/\s+/).filter(Boolean);
  return (parts.map((p) => p[0]).join('').slice(0, 2) || 'K').toUpperCase();
}
