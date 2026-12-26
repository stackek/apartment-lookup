import { describe, expect, it } from 'vitest';
import { extractOlxState, olxStateDiagnostics } from './olx-state';

function htmlWithState(state: unknown): string {
  const json = JSON.stringify(state);
  return `<html><script>window.__PRERENDERED_STATE__= ${JSON.stringify(json)};</script></html>`;
}

describe('extractOlxState', () => {
  it('parses standard double-quoted state assignment', () => {
    const state = { listing: { listing: { ads: [{ id: 1 }] } } };
    expect(extractOlxState(htmlWithState(state))).toEqual(state);
  });

  it('parses assignment with whitespace, no semicolon, JSON.parse wrapper or single quotes', () => {
    const state = { ad: { ad: { id: 2 } } };
    const json = JSON.stringify(state);
    const double = JSON.stringify(json);
    expect(extractOlxState(`window.__PRERENDERED_STATE__ = ${double}`)).toEqual(state);
    expect(extractOlxState(`window.__PRERENDERED_STATE__=JSON.parse(${double});`)).toEqual(state);
    const single = `'${json.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
    expect(extractOlxState(`window.__PRERENDERED_STATE__ = ${single};`)).toEqual(state);
  });

  it('throws with useful diagnostics when state is missing', () => {
    const html = '<html><body><h1>Access denied</h1></body></html>';
    expect(() => extractOlxState(html)).toThrow('Nie znaleziono danych OLX');
    const details = olxStateDiagnostics(html);
    expect(details.join(' ')).toContain('Długość odpowiedzi HTML');
    expect(details.join(' ')).toContain('Access denied');
  });
});
