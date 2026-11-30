/*
  reveal.tsx: the small motion helpers of the landing page and the app (no library).

    useReveal()   a section reveals once when 15 % of it enters the viewport: its children
                  marked data-rv rise in, in document order, 70 ms apart (heading first,
                  then the cards). CSS: .rv-armed / .is-in in base.css.
    CountUp       a number that counts up from 0 in 900 ms the first time it is seen.
    useRouteFade  the main content of each app route fades in (opacity and a 6 px rise).

  Everything is off under prefers-reduced-motion: the content is simply there.
*/
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export const prefersReducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Calls `onIn` once, the first time the element is 15 % visible (at once without IntersectionObserver). */
function whenSeen(el: Element, onIn: () => void, threshold = 0.15): () => void {
  if (typeof IntersectionObserver === 'undefined') {
    onIn();
    return () => {};
  }
  const io = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        io.disconnect();
        onIn();
      }
    },
    { threshold },
  );
  io.observe(el);
  return () => io.disconnect();
}

export function useReveal<T extends HTMLElement = HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.querySelectorAll<HTMLElement>('[data-rv]').forEach((c, i) => c.style.setProperty('--rv', String(i)));
    if (prefersReducedMotion()) return;
    el.classList.add('rv-armed');
    return whenSeen(el, () => el.classList.add('is-in'));
  }, []);
  return ref;
}

/** True once the element has been 15 % visible. */
export function useSeen(ref: React.RefObject<HTMLElement | null>): boolean {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    return whenSeen(el, () => setSeen(true));
  }, [ref, seen]);
  return seen;
}

/** "−17%", "0.98", "83%": counts up from 0 when first seen. Screen readers get the final value. */
export function CountUp({ value, decimals = 0, suffix = '', ms = 900 }: { value: number; decimals?: number; suffix?: string; ms?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [v, setV] = useState(() => (prefersReducedMotion() ? value : 0));
  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion()) return;
    let raf = 0;
    const stop = whenSeen(el, () => {
      const t0 = performance.now();
      const tick = (t: number) => {
        const k = Math.min(1, (t - t0) / ms);
        setV(value * (1 - Math.pow(1 - k, 3)));
        if (k < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });
    return () => {
      stop();
      cancelAnimationFrame(raf);
    };
  }, [value, ms]);
  const fmt = (n: number) => {
    const abs = Math.abs(n).toFixed(decimals);
    return `${n < 0 && Number(abs) !== 0 ? '−' : ''}${abs}${suffix}`;
  };
  return (
    <span ref={ref}>
      <span aria-hidden>{fmt(v)}</span>
      <span className="sr-only">{fmt(value)}</span>
    </span>
  );
}

/** Fades the element in (220 ms, 6 px rise) each time `key` changes. */
export function useRouteFade<T extends HTMLElement>(key: string) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof el.animate !== 'function' || prefersReducedMotion()) return;
    el.animate(
      [
        { opacity: 0, translate: '0 6px' },
        { opacity: 1, translate: '0 0' },
      ],
      { duration: 220, easing: 'ease-out' },
    );
  }, [key]);
  return ref;
}
