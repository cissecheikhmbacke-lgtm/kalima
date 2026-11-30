// Writes public/demo/geometry-right-triangles.pdf: Mrs. Sow's course notes for the demo's
// Document panel (A6). A tiny hand-made PDF (Helvetica, WinAnsi), no dependency.
import { writeFileSync } from 'node:fs';

const PAGES = [
  [
    ['h', 'Right triangles: course notes'],
    ['s', 'Geometry, Mrs. Sow. Chapter 4.'],
    ['h2', '1. Vocabulary'],
    ['p', 'A right triangle has one angle of 90 degrees. The side across from'],
    ['p', 'the right angle is the hypotenuse: it is always the longest side.'],
    ['p', 'The two other sides are the legs.'],
    ['h2', '2. The Pythagorean theorem'],
    ['p', 'In a right triangle with legs a and b and hypotenuse c:'],
    ['eq', 'a\u00b2 + b\u00b2 = c\u00b2'],
    ['p', 'It only works in a right triangle. Square the two legs, add them,'],
    ['p', 'then take the square root of the sum to get c.'],
  ],
  [
    ['h2', '3. Worked example'],
    ['p', 'Legs 5 cm and 12 cm. Find the hypotenuse.'],
    ['eq', '5\u00b2 + 12\u00b2 = c\u00b2'],
    ['eq', '25 + 144 = 169'],
    ['eq', 'c = square root of 169 = 13 cm'],
    ['p', 'Check: the hypotenuse is longer than each leg.'],
    ['h2', '4. Finding a leg'],
    ['p', 'When c is known, subtract instead of adding:'],
    ['eq', 'a\u00b2 = c\u00b2 \u2212 b\u00b2'],
    ['h2', '5. Common mistakes'],
    ['p', 'Adding the sides instead of their squares.'],
    ['p', 'Forgetting the square root at the end: c\u00b2 is not c.'],
    ['p', 'Using the theorem in a triangle with no right angle.'],
  ],
];
const STYLE = { h: [20, 'F2', 30], s: [11, 'F1', 26], h2: [14, 'F2', 30], p: [12, 'F1', 18], eq: [13, 'F3', 22] };
const BS = String.fromCharCode(92); // a backslash
const win = (t) =>
  [...t].map((c) => (c === '²' ? BS + '262' : c === '−' ? '-' : c === '(' || c === ')' || c === BS ? BS + c : c)).join('');

const objs = [];
const add = (s) => (objs.push(s), objs.length);
const catalog = add('');
const pagesObj = add('');
const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
const f3 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Italic /Encoding /WinAnsiEncoding >>');
const kids = [];
for (const lines of PAGES) {
  let y = 780;
  let s = '';
  for (const [k, t] of lines) {
    const [size, font, lead] = STYLE[k];
    y -= lead;
    s += `BT /${font} ${size} Tf ${k === 'eq' ? 90 : 72} ${y} Td (${win(t)}) Tj ET\n`;
  }
  s += `BT /F1 9 Tf 72 40 Td (Kalima demo, original course notes) Tj ET\n`;
  const content = add(`<< /Length ${Buffer.byteLength(s, 'latin1')} >>\nstream\n${s}endstream`);
  kids.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R /F3 ${f3} 0 R >> >> /Contents ${content} 0 R >>`));
}
objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
let out = '%PDF-1.4\n';
const offs = [];
objs.forEach((o, i) => {
  offs.push(Buffer.byteLength(out, 'latin1'));
  out += `${i + 1} 0 obj\n${o}\nendobj\n`;
});
const xref = Buffer.byteLength(out, 'latin1');
out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}`;
out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
writeFileSync('public/demo/geometry-right-triangles.pdf', Buffer.from(out, 'latin1'));
console.log('wrote', out.length, 'bytes');
