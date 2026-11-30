/*
  Term.tsx: product and tech words that the browser must not translate.

  Chrome's page translation turned the "Cloud" chip into "Nuage" in French. Product words
  (Kalima, Next line, Test my tutor...), tech names (Gemini Nano, Firebase AI Logic, Chrome)
  and class codes are wrapped in <span translate="no">, and only them: the rest of the page
  still translates.

    <Term>Next line</Term>        one word or name
    terms("Runs in Chrome")       a string -> nodes, every listed term wrapped
    withTerms(<p>...</p>)         the same inside a JSX tree: the children written in it
                                  (a component's own output is not seen: wrap it there)
*/
import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react';

export function Term({ children }: { children: ReactNode }) {
  return <span translate="no">{children}</span>;
}

/** Longest first, so "Gemini Nano" wins over "Gemini". Case-sensitive: "the cloud" in prose may translate, the "Cloud" chip may not. */
export const TERMS = [
  'Firebase AI Logic',
  'Gemini Nano',
  'Test my tutor',
  'On device',
  'Wi-Fi off',
  'Next line',
  'Show all',
  'Assignment',
  'Revision',
  'Firebase',
  'Gemini',
  'Chrome',
  'Kalima',
  'Cloud',
  'DEMO42',
  'GEO305',
  'ALGO24',
];
const RE = new RegExp(`(?<![\\w-])(${TERMS.map((t) => t.replace(/[-]/g, '\\-')).join('|')})(?![\\w-])`, 'g');

/** Splits a string and wraps every listed term in <Term>. Strings without a term come back as they are. */
export function terms(text: string): ReactNode {
  RE.lastIndex = 0;
  if (!RE.test(text)) return text;
  const parts = text.split(RE);
  return parts.map((p, i) => (i % 2 ? <Term key={i}>{p}</Term> : p || null));
}

/** Wraps the terms found in the text of a JSX tree (skips anything already marked translate="no"). */
export function withTerms(node: ReactNode): ReactNode {
  if (typeof node === 'string') return terms(node);
  if (Array.isArray(node)) return Children.map(node, (c) => withTerms(c));
  if (!isValidElement(node)) return node;
  const el = node as ReactElement<{ children?: ReactNode; translate?: string }>;
  if (el.props.translate === 'no' || el.props.children === undefined) return el;
  const kids = el.props.children;
  return cloneElement(el, undefined, ...(Array.isArray(kids) ? kids.map((k) => withTerms(k)) : [withTerms(kids)]));
}
