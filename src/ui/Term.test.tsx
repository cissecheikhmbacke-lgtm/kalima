// Product and tech words are wrapped in translate="no"; the rest of the text is left to the browser.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { terms, withTerms } from './Term';

const html = (n: React.ReactNode) => renderToStaticMarkup(<>{n}</>);

describe('terms', () => {
  it('wraps each listed term and nothing else', () => {
    expect(html(terms('Runs in Chrome with Gemini Nano, keeps working with the Wi-Fi off.'))).toBe(
      'Runs in <span translate="no">Chrome</span> with <span translate="no">Gemini Nano</span>, keeps working with the <span translate="no">Wi-Fi off</span>.',
    );
  });
  it('keeps "Cloud" the chip but lets "the cloud" in prose translate', () => {
    expect(html(terms('Cloud only on this device'))).toBe('<span translate="no">Cloud</span> only on this device');
    expect(html(terms('prepared in the cloud'))).toBe('prepared in the cloud');
  });
  it('prefers the longest name and leaves strings without a term as they are', () => {
    expect(html(terms('Built with Firebase AI Logic'))).toBe('Built with <span translate="no">Firebase AI Logic</span>');
    expect(terms('Hints, not answers.')).toBe('Hints, not answers.');
  });
});

describe('withTerms', () => {
  it('walks a JSX tree and skips what is already translate="no"', () => {
    const out = html(
      withTerms(
        <p>
          Press <b>Next line</b> in Kalima.<span translate="no">Kalima</span>
        </p>,
      ),
    );
    expect(out).toBe(
      '<p>Press <b><span translate="no">Next line</span></b> in <span translate="no">Kalima</span>.<span translate="no">Kalima</span></p>',
    );
  });
});
