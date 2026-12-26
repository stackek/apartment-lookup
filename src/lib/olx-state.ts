export const OLX_STATE_MARKER = '__PRERENDERED_STATE__';

function skipWhitespace(text: string, index: number): number {
  let i = index;
  while (i < text.length && /\s/.test(text[i])) i++;
  return i;
}

function readQuotedLiteral(text: string, start: number, quote: string): { literal: string; end: number } | null {
  let i = start + 1;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (ch === quote) {
      return { literal: text.slice(start, i + 1), end: i + 1 };
    }
    i++;
  }
  return null;
}

function decodeSingleQuotedLiteral(literal: string): string {
  const inner = literal.slice(1, -1).replace(/\\'/g, "'");
  return JSON.parse(`"${inner.replace(/"/g, '\\"')}"`) as string;
}

function decodeStateLiteral(literal: string, quote: string): unknown {
  const unquoted = quote === '"' ? (JSON.parse(literal) as string) : decodeSingleQuotedLiteral(literal);
  if (typeof unquoted !== 'string') throw new Error('Nieoczekiwany format danych OLX.');
  return JSON.parse(unquoted);
}

function tryParseObjectLiteral(text: string, start: number): unknown | null {
  let depth = 0;
  let inString = false;
  let quote = '';
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) inString = false;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inString = true;
      quote = ch;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(text.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

/**
 * Extract `window.__PRERENDERED_STATE__` without a regex over the whole document.
 * Large mobile responses (~2 MB) were failing the old quoted-string regex on WebKit.
 */
export function extractOlxState(html: string): any {
  let from = 0;
  while (from < html.length) {
    const markerAt = html.indexOf(OLX_STATE_MARKER, from);
    if (markerAt < 0) break;
    from = markerAt + OLX_STATE_MARKER.length;

    let i = skipWhitespace(html, from);
    if (html[i] !== '=') continue;
    i = skipWhitespace(html, i + 1);

    if (html.startsWith('JSON.parse', i)) {
      i += 'JSON.parse'.length;
      i = skipWhitespace(html, i);
      if (html[i] !== '(') continue;
      i = skipWhitespace(html, i + 1);
    }

    if (html[i] === '{') {
      const parsed = tryParseObjectLiteral(html, i);
      if (parsed != null) return parsed;
      continue;
    }

    const quote = html[i];
    if (quote !== '"' && quote !== "'") continue;
    const literal = readQuotedLiteral(html, i, quote);
    if (!literal) continue;
    try {
      return decodeStateLiteral(literal.literal, quote);
    } catch {
      /* try a later occurrence of the marker */
    }
  }
  throw new Error('Nie znaleziono danych OLX w odpowiedzi.');
}

/** Human-readable response diagnostics for the error (i) tooltip. */
export function olxStateDiagnostics(html: string): string[] {
  const details: string[] = [`Długość odpowiedzi HTML: ${html.length} B`];
  let count = 0;
  let firstAt = -1;
  let pos = 0;
  while ((pos = html.indexOf(OLX_STATE_MARKER, pos)) >= 0) {
    count++;
    if (firstAt < 0) firstAt = pos;
    pos += OLX_STATE_MARKER.length;
  }
  details.push(`Wystąpienia ${OLX_STATE_MARKER}: ${count}`);
  if (firstAt >= 0) {
    const snippet = html
      .slice(Math.max(0, firstAt - 40), firstAt + 240)
      .replace(/\s+/g, ' ')
      .trim();
    details.push(`Fragment wokół znacznika: ${snippet}`);
  } else {
    const preview = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 300);
    details.push(`Początek odpowiedzi: ${preview || '(brak tekstu)'}`);
  }
  return details;
}
