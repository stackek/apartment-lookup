/**
 * Network transport for the static app.
 *
 * - OLX sends `Access-Control-Allow-Origin: *` on listing pages, so the browser
 *   fetches it directly (no backend, no cookies, no referrer).
 * - Otodom does not send CORS headers. A static GitHub Pages site cannot read
 *   its responses directly, so public CORS relays are used as a transport-only
 *   fallback. They are configurable at build time with VITE_RELAYS, e.g.
 *   `VITE_RELAYS="https://my-relay.example/?url={urlEncoded}"`.
 */

import { extractOlxState, olxStateDiagnostics } from './olx-state';

export interface RelayTemplate {
  id: string;
  template: string;
}

export const DEFAULT_RELAYS: RelayTemplate[] = [
  { id: 'cors.dev', template: 'https://proxy.cors.dev/{url}' },
  { id: 'codetabs.app', template: 'https://www.codetabs.app/v1/proxy?quest={urlEncoded}' }
];

function parseRelayTemplates(raw: string | undefined): RelayTemplate[] {
  if (!raw || !raw.trim()) return DEFAULT_RELAYS;
  return raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((template, index) => {
      let id = `relay-${index + 1}`;
      try {
        const sample = template.replace('{urlEncoded}', 'https%3A%2F%2Fexample.com').replace('{url}', 'https://example.com');
        id = new URL(sample).hostname;
      } catch {
        /* keep fallback id */
      }
      return { id, template };
    });
}

export const RELAYS: RelayTemplate[] = parseRelayTemplates(import.meta.env.VITE_RELAYS as string | undefined);

export function relayUrl(relay: RelayTemplate, target: string): string {
  if (relay.template.includes('{urlEncoded}')) {
    return relay.template.replaceAll('{urlEncoded}', encodeURIComponent(target));
  }
  return relay.template.replaceAll('{url}', target);
}

export class SourceFetchError extends Error {
  source: 'olx' | 'otodom';
  attempts: string[];
  constructor(source: 'olx' | 'otodom', message: string, attempts: string[] = []) {
    super(message);
    this.name = 'SourceFetchError';
    this.source = source;
    this.attempts = attempts;
  }
}

function isAbort(e: unknown): boolean {
  return e instanceof DOMException && e.name === 'AbortError' || (typeof e === 'object' && e !== null && (e as { name?: string }).name === 'AbortError');
}

async function fetchWithTimeout(
  input: string,
  opts: { signal?: AbortSignal; timeoutMs: number; signalLabel?: string }
): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, opts.timeoutMs);
  const onAbort = () => controller.abort();
  if (opts.signal) {
    if (opts.signal.aborted) controller.abort();
    else opts.signal.addEventListener('abort', onAbort, { once: true });
  }
  try {
    return await fetch(input, {
      signal: controller.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer'
    });
  } catch (e) {
    if (opts.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    if (timedOut) throw new Error('Przekroczono czas oczekiwania na odpowiedź.');
    throw e;
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', onAbort);
  }
}

function shortError(e: unknown): string {
  if (e instanceof Error) {
    const message = e.message.slice(0, 240);
    return message ? `${e.name}: ${message}` : e.name;
  }
  return String(e).slice(0, 240);
}

async function fetchViaRelays(
  target: string,
  validate: (text: string) => boolean,
  opts: { signal?: AbortSignal; timeoutMs?: number }
): Promise<{ text: string; relayId: string }> {
  const attempts: string[] = [];
  for (const relay of RELAYS) {
    if (opts.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    try {
      const res = await fetchWithTimeout(relayUrl(relay, target), {
        signal: opts.signal,
        timeoutMs: opts.timeoutMs ?? 12000
      });
      if (!res.ok) {
        attempts.push(`${relay.id}: HTTP ${res.status} ${res.statusText ?? ''}`.trim());
        continue;
      }
      const text = await res.text();
      if (!validate(text)) {
        attempts.push(`${relay.id}: nieoczekiwana odpowiedź (${text.length} B)`);
        continue;
      }
      return { text, relayId: relay.id };
    } catch (e) {
      if (opts.signal?.aborted || isAbort(e)) throw new DOMException('Aborted', 'AbortError');
      attempts.push(`${relay.id}: ${shortError(e)}`);
    }
  }
  throw new SourceFetchError('otodom', 'Nie udało się pobrać danych przez przekaźnik CORS.', attempts);
}

export function isValidOlxHtml(text: string): boolean {
  try {
    extractOlxState(text);
    return true;
  } catch {
    return false;
  }
}

export function isValidOtodomHtml(text: string): boolean {
  return text.includes('__NEXT_DATA__');
}

export interface FetchResult {
  text: string;
  relayId: string;
}

/**
 * OLX redirects mobile browsers from www.olx.pl to m.olx.pl. That 302 response has no
 * CORS headers, so iOS Safari rejects the cross-origin redirect. Requesting m.olx.pl
 * directly (same page state, ACAO: *) avoids the redirect.
 */
export function olxMobileUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (!/^https?:$/.test(parsed.protocol)) return null;
    if (parsed.hostname === 'm.olx.pl') return null;
    if (!/(?:^|\.)olx\.pl$/i.test(parsed.hostname)) return null;
    parsed.hostname = 'm.olx.pl';
    return parsed.toString();
  } catch {
    return null;
  }
}

export function isMobileOlxClient(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod|Android|Mobi/i.test(ua)) return true;
  // iPadOS can report a desktop Mac user agent while still having touch points.
  return navigator.platform === 'MacIntel' && (navigator.maxTouchPoints ?? 0) > 1;
}

/** Fetch an OLX page: direct browser fetch first, CORS relays only as fallback. */
export async function fetchOlxHtml(url: string, signal?: AbortSignal, timeoutMs = 14000): Promise<FetchResult> {
  const attempts: string[] = [];
  const mobileUrl = olxMobileUrl(url);
  const useMobileFirst = isMobileOlxClient() && mobileUrl != null;
  const primary = useMobileFirst ? mobileUrl! : url;
  const secondary = mobileUrl && !useMobileFirst ? mobileUrl : url !== primary ? url : null;
  const targets = [{ url: primary, timeoutMs, label: 'direct' }];
  if (secondary && secondary !== primary) {
    targets.push({ url: secondary, timeoutMs: Math.min(timeoutMs, 5000), label: 'direct-alt' });
  }
  for (const target of targets) {
    try {
      const res = await fetchWithTimeout(target.url, { signal, timeoutMs: target.timeoutMs });
      if (res.ok) {
        const text = await res.text();
        if (isValidOlxHtml(text)) return { text, relayId: 'direct' };
        const details = olxStateDiagnostics(text).slice(0, 2).join('; ');
        attempts.push(
          `${target.label} (${target.url}): nieoczekiwana odpowiedź ${res.status} (${text.length} B, ${details})`
        );
      } else {
        const type = res.headers?.get?.('content-type') ?? '';
        attempts.push(
          `${target.label} (${target.url}): HTTP ${res.status} ${res.statusText ?? ''}${type ? `, ${type}` : ''}`.trim()
        );
      }
    } catch (e) {
      if (signal?.aborted || isAbort(e)) throw new DOMException('Aborted', 'AbortError');
      attempts.push(`${target.label} (${target.url}, timeout ${target.timeoutMs} ms): ${shortError(e)}`);
    }
  }
  // Fallback for networks/browsers where the direct OLX request is blocked.
  try {
    const viaRelay = await fetchViaRelays(url, isValidOlxHtml, { signal, timeoutMs });
    return viaRelay;
  } catch (e) {
    if (signal?.aborted || isAbort(e)) throw new DOMException('Aborted', 'AbortError');
    if (e instanceof SourceFetchError) attempts.push(...e.attempts);
    throw new SourceFetchError('olx', 'OLX nie odpowiedział.', attempts);
  }
}

/** Fetch an Otodom page. Otodom lacks CORS headers, so relays are always used. */
export async function fetchOtodomHtml(url: string, signal?: AbortSignal, timeoutMs = 12000): Promise<FetchResult> {
  try {
    const result = await fetchViaRelays(url, isValidOtodomHtml, { signal, timeoutMs });
    return result;
  } catch (e) {
    if (signal?.aborted || isAbort(e)) throw new DOMException('Aborted', 'AbortError');
    if (e instanceof SourceFetchError) throw new SourceFetchError('otodom', 'Otodom nie odpowiedział przez przekaźnik CORS.', e.attempts);
    throw new SourceFetchError('otodom', 'Otodom nie odpowiedział.', [shortError(e)]);
  }
}

/** Concise human-friendly error description for banners. Full attempts live in sourceErrorDetails(). */
export function describeSourceError(e: unknown): string {
  if (e instanceof SourceFetchError) return e.message;
  if (e instanceof Error) return e.message;
  return 'Nieznany błąd sieci.';
}

/** All useful details for the `(i)` tooltip: attempt URLs, HTTP statuses, timeouts, parser diagnostics. */
export function sourceErrorDetails(e: unknown): string[] {
  if (e instanceof SourceFetchError) {
    const details = [`Źródło: ${e.source === 'olx' ? 'OLX' : 'Otodom'}`, `Błąd: ${e.message}`];
    details.push(...e.attempts);
    return details;
  }
  if (e instanceof Error) {
    return [`Typ: ${e.name}`, `Błąd: ${e.message || '(brak komunikatu)'}`];
  }
  return [`Nieznany błąd: ${String(e).slice(0, 300)}`];
}

export function isAbortError(e: unknown): boolean {
  return isAbort(e);
}

/** Run async tasks with limited concurrency; preserves input order. */
export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
  signal?: AbortSignal
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const count = Math.max(1, Math.min(limit, items.length || 1));
  async function run() {
    while (true) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const index = next++;
      if (index >= items.length) return;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: count }, () => run()));
  return results;
}
