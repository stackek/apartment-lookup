import type { ExtraCost, ExtraKey, PriceBreakdown, PriceStatus } from './types';
import { cleanText, htmlToText, norm } from './text';
import { round2 } from './format';

/* -------------------------------------------------------------------------- */
/*  Amount parsing                                                             */
/* -------------------------------------------------------------------------- */

const NUM = String.raw`(?:\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d{1,3}(?:\.\d{3})+|\d+)(?:[.,]\d{1,2})?`;
const CUR = String.raw`(?:zł|zl|pln|złotych|zlotych)(?![\p{L}])`;

interface ParsedAmount {
  value: number;
  start: number;
  end: number;
  raw: string;
  range?: [number, number];
}

function parseNumeric(raw: string): number {
  const s = raw.replace(/[ \u00a0\u202f]/g, '');
  if (s.includes(',') && s.includes('.')) return Number.parseFloat(s.replace(/\./g, '').replace(',', '.'));
  if (s.includes(',')) {
    const [a, b] = s.split(',');
    if (b.length === 3 && a.length <= 3) return Number.parseFloat(a + b);
    return Number.parseFloat(`${a}.${b}`);
  }
  if (s.includes('.')) {
    const parts = s.split('.');
    if (parts.length > 2 || parts[1].length === 3) return Number.parseFloat(parts.join(''));
    return Number.parseFloat(s);
  }
  return Number.parseFloat(s);
}

function extractAmounts(text: string): ParsedAmount[] {
  const result: ParsedAmount[] = [];
  const rangeRe = new RegExp(`(${NUM})\\s*(?:-|–|—|\\bdo\\b)\\s*(${NUM})\\s*${CUR}`, 'giu');
  let m: RegExpExecArray | null;
  while ((m = rangeRe.exec(text))) {
    const a = parseNumeric(m[1]);
    const b = parseNumeric(m[2]);
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    if (lo <= 0 || hi > 100000) continue;
    result.push({
      value: round2((lo + hi) / 2),
      start: m.index,
      end: m.index + m[0].length,
      raw: m[0],
      range: [lo, hi]
    });
  }
  const amountRe = new RegExp(`(${NUM})\\s*${CUR}|(${NUM})\\s*,-`, 'giu');
  while ((m = amountRe.exec(text))) {
    const start = m.index;
    const end = m.index + m[0].length;
    if (result.some((r) => start < r.end && end > r.start)) continue;
    const rawNum = m[1] ?? m[2];
    const value = parseNumeric(rawNum);
    if (!Number.isFinite(value) || value <= 0) continue;
    result.push({ value: round2(value), start, end, raw: m[0] });
  }
  return result.sort((a, b) => a.start - b.start);
}

const BARE_AMOUNT_RE = /(?<![\d.,])(\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d+)(?:[.,](\d{1,2}))?(?![\d.,])/gu;

/** Amounts written without a currency sign, e.g. "czynsz administracyjny 805,33". */
function extractBareAmounts(text: string): ParsedAmount[] {
  const out: ParsedAmount[] = [];
  BARE_AMOUNT_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = BARE_AMOUNT_RE.exec(text))) {
    const start = m.index;
    const end = start + m[0].length;
    const tail = text.slice(end, end + 16);
    if (/^\s*(?:%|m²|m2\b|m\b|osob|os\.|os\b|pok|pieter|piętr|rok|lat|miesi|mc\b|m-c|msc|mies\w*|min|km|miejsc|szt|dni|tyg|klat|poziom|komnat|łazien|lazien|sypialn|okien|balkon|pokoi|pokoj)/i.test(tail)) continue;
    if (/^[A-Za-zĄĆĘŁŃÓŚŹŻąćęłńóśźż]/.test(tail)) continue;
    const rawNum = `${m[1]}${m[2] ? `,${m[2]}` : ''}`;
    const value = parseNumeric(rawNum);
    if (Number.isFinite(value) && value > 0) out.push({ value: round2(value), start, end, raw: m[0] });
  }
  return out;
}

function extractAnyAmounts(text: string): ParsedAmount[] {
  const strict = extractAmounts(text);
  return strict.length ? strict : extractBareAmounts(text);
}

/* -------------------------------------------------------------------------- */
/*  Text preparation                                                           */
/* -------------------------------------------------------------------------- */

function stripBullet(line: string): string {
  return line.replace(/^[\s•*·–—-]+/, '').trim();
}

const ABBREVIATIONS = /(?:^|[\s(])(?:ok|np|m\.in|tzw|wg|ul|al|pl|os|itp|itd|tj|nr|r|tys|mln|godz|min|max|św|sw|ks|gen|płd|pn|zach|wsch|str|pkt|ust|art|tel|kom)$/;

/** Split a line into sentences, protecting common abbreviations. */
function splitSentences(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  for (let i = 0; i < text.length - 1; i++) {
    const ch = text[i];
    if (ch !== '.' && ch !== '!' && ch !== '?') continue;
    const rest = text.slice(i + 1);
    const ws = /^\s+(?=[A-ZĄĆĘŁŃÓŚŹŻ0-9(„"'])/.exec(rest);
    if (!ws) continue;
    const before = norm(text.slice(Math.max(0, i - 14), i)).trim();
    if (ch === '.' && ABBREVIATIONS.test(before)) continue;
    out.push(text.slice(start, i + 1));
    start = i + 1 + ws[0].length;
    i = start - 2;
  }
  out.push(text.slice(start));
  return out.map((s) => s.trim()).filter(Boolean);
}

function toSentences(plain: string): string[] {
  const lines = plain.replace(/\r\n?/g, '\n').split('\n');
  const sentences: string[] = [];
  for (const rawLine of lines) {
    const line = stripBullet(rawLine);
    if (!line) continue;
    for (const s of splitSentences(line)) {
      const cleaned = cleanText(s);
      if (cleaned) sentences.push(cleaned);
    }
  }
  return sentences;
}

/** Remove parenthetical groups (including nested ones). */
function stripParens(text: string): string {
  let depth = 0;
  let out = '';
  for (const ch of text) {
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (depth === 0) out += ch;
  }
  return out;
}

function parenDepthAt(text: string, index: number): number {
  let depth = 0;
  for (let i = 0; i < index && i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')') depth = Math.max(0, depth - 1);
  }
  return depth;
}

function parenContents(text: string): string {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of text) {
    if (ch === '(') {
      depth++;
      if (depth === 1) current = '';
    } else if (ch === ')') {
      if (depth === 1) parts.push(current);
      depth = Math.max(0, depth - 1);
    } else if (depth >= 1) {
      current += ch;
    }
  }
  return parts.join(' ');
}

/* -------------------------------------------------------------------------- */
/*  Clause splitting                                                           */
/* -------------------------------------------------------------------------- */

interface Clause {
  text: string;
  afterPlus: boolean;
}

/** True when the upcoming fragment is a heading ending with a colon before the next separator,
 * e.g. "media: 650 zł" in "Czynsz administracyjny + media: 650 zł". */
function isHeadingAhead(rest: string): boolean {
  const m = /^[^+,;.()]*/.exec(rest);
  const segment = m ? m[0] : rest;
  if (/^\s*plus\b/i.test(rest)) return true;
  return segment.includes(':');
}

function splitClauses(sentence: string): Clause[] {
  const result: Clause[] = [];
  let current = '';
  let depth = 0;
  let afterPlus = false;

  const push = (nextAfterPlus: boolean) => {
    const text = current.trim().replace(/^[.\-–—:;•*]+/, '').trim();
    if (text) result.push({ text, afterPlus });
    current = '';
    afterPlus = nextAfterPlus;
  };

  for (let i = 0; i < sentence.length; i++) {
    const ch = sentence[i];
    if (ch === '(') {
      depth++;
      current += ch;
      continue;
    }
    if (ch === ')') {
      depth = Math.max(0, depth - 1);
      current += ch;
      continue;
    }
    if (depth === 0) {
      if (ch === ';' || ch === '•' || ch === '·') {
        push(false);
        continue;
      }
      if (ch === '+') {
        // "Czynsz administracyjny + media: 650 zł" is a heading, not a separator yet.
        // Otherwise split (e.g. "media (prąd, gaz) wg zużycia + internet 60 zł").
        if (/\d/.test(current) || !isHeadingAhead(sentence.slice(i + 1))) {
          push(true);
          continue;
        }
      }
      if (ch === ',') {
        const prev = sentence[i - 1] ?? '';
        const next = sentence[i + 1] ?? '';
        const decimal = /\d/.test(prev) && (/\d/.test(next) || next === '-');
        if (!decimal) {
          push(false);
          continue;
        }
      }
      if (ch === ' ') {
        // " plus " as a separator, only after a fragment containing a number
        const rest = sentence.slice(i);
        const m = /^\splus\s+/i.exec(rest);
        if (m && (/\d/.test(current) || !isHeadingAhead(sentence.slice(i + m[0].length)))) {
          push(true);
          i += m[0].length - 1;
          continue;
        }
      }
    }
    current += ch;
  }
  push(false);
  return result;
}

/* -------------------------------------------------------------------------- */
/*  Pattern definitions (all matched against norm() text)                      */
/* -------------------------------------------------------------------------- */

const BASE_RE =
  /\b(?:czynsz\s+najmu|najem|wynajmu|wynajem|cena\s+(?:mieszkania|najmu|wynajmu|oferty)|oplata\s+za\s+wynajem|odstepne|stawka\s+najmu|koszt\s+(?:wynajmu|najmu)|czynsz\s+(?:miesieczny\s+)?wynosi|miesieczny\s+czynsz|oplata\s+miesieczna)\b/;

const ADMIN_RE =
  /\b(?:czynsz\w*\s+(?:administracyjn\w*|eksploatacyjn\w*|do\s+wspolnoty|dla\s+wspolnoty|do\s+spoldzielni|dla\s+spoldzielni|do\s+zarzad\w*|do\s+administratora|u\s+administratora|na\s+fundusz\s+remontowy)|(?:oplat\w*|oplata|zaliczk\w*)\s+(?:administracyjn\w*|eksploatacyjn\w*|na\s+czynsz\w*|na\s+poczet\s+czynsz\w*|do\s+wspolnoty|do\s+spoldzielni)|oplat\w*\s+za\s+czesc\w*\s+wspoln\w*|czesc\w*\s+wspoln\w*|administracj\w*|fundusz\s+remontowy|czynsz\w*\s+adm\.?)\b/;

const ADMIN_RE_G =
  /\b(?:czynsz\w*\s+(?:administracyjn\w*|eksploatacyjn\w*|do\s+wspolnoty|dla\s+wspolnoty|do\s+spoldzielni|dla\s+spoldzielni|do\s+zarzad\w*|do\s+administratora|u\s+administratora|na\s+fundusz\s+remontowy)|(?:oplat\w*|oplata|zaliczk\w*)\s+(?:administracyjn\w*|eksploatacyjn\w*|na\s+czynsz\w*|na\s+poczet\s+czynsz\w*|do\s+wspolnoty|do\s+spoldzielni)|oplat\w*\s+za\s+czesc\w*\s+wspoln\w*|czesc\w*\s+wspoln\w*|administracj\w*|fundusz\s+remontowy|czynsz\w*\s+adm\.?)\b/g;

const ONE_TIME_RE = /\b(?:kaucj\w*|prowizj\w*|wpisow\w*|jednorazow\w*|oplat\w*\s+wstepn\w*|odstepneg\w*|odstepne\s+dla\s+wynajmujacego)\b/;

const CONDITIONAL_EXTRA_RE = /\b(?:przy\s+dodatkow\w*\s+osob\w*|za\s+dodatkow\w*\s+osob\w*|kazd\w*\s+kolejn\w*\s+osob\w*|dodatkowa\s+osoba|kolejna\s+osoba)\b/;

const OPTIONAL_RE = /\b(?:opcjonaln\w*|mozliwosc\s+(?:wynaj\w*|skorzyst\w*|dostaw\w*)|na\s+zyczenie|w\s+razie\s+potrzeby|nieobowiazkow\w*)\b/;

const TOTAL_BEFORE_RE =
  /\b(?:laczny\s+koszt|łączny\s+koszt|koszt\s+laczny|koszt\s+całkowity|koszt\s+calokowity|calokowity\s+koszt|całkowity\s+koszt|lacznie|łącznie|razem|do\s+zaplaty|do\s+zapłaty|total)\b[^0-9]{0,32}/g;

const TOTAL_AFTER_RE = /(?:^|[\s\-–—])(?:lacznie|łącznie|razem)\b/g;

const PLUS_MEDIA_AFTER_RE = /^\s*(?:\+|plus)\s*(?:media|oplaty|opłaty|rachunki|czynsz)\b/;

const PAREN_LUMP_HINT_RE = /^(?:\s*)(?:zawiera|w\s+tym|obejmuje|na\s+pokrycie|w\s+sklad|w\s+skład|wliczone)/;

const GENERIC_LUMP_RE =
  /\b(oplaty\s+dodatkow\w*|dodatkowe\s+oplaty|oplaty\s+miesieczn\w*|oplaty\s+za\s+media|media|rachunki|ryczalt|oplaty(?!\s+(?:licznikow\w*|za\s+zuzycie\w*)))\b/;

const GENERIC_LUMP_RE_G =
  /\b(oplaty\s+dodatkow\w*|dodatkowe\s+oplaty|oplaty\s+miesieczn\w*|oplaty\s+za\s+media|media|rachunki|ryczalt|oplaty(?!\s+(?:licznikow\w*|za\s+zuzycie\w*)))\b/g;

const PARKING_RE = /\b(?:parking\w*|garaz\w*|miejsce\s+postojow\w*|miejsca\s+postojowe|komorka\s+lokatorsk\w*)\b/g;

const INTERNET_RE = /\b(?:internet\w*|wi-?fi|telewizj\w*|kablow\w*|tv)\b/g;

const UTILITY_RES: { name: string; re: RegExp }[] = [
  { name: 'prąd', re: /\b(?:prad\w*|energi[aęe]\w*)\b/ },
  { name: 'gaz', re: /\b(?:gaz\w*)\b/ },
  { name: 'woda', re: /\b(?:wod(?:a|e|y|zie)|woda|wode|wody)\b/ },
  { name: 'ogrzewanie', re: /\b(?:ogrzewan\w*|centralne\s+ogrzewanie|co(?!\s*(?:\d|mies|msc|tyg|dzien|rok|godz|najem|osob)))\b/ },
  { name: 'wywóz odpadów', re: /\b(?:smieci\w*|odpad\w*|nieczystosci\w*|wywoz\w*)\b/ }
];

const UTILITY_KEYWORDS_FOR_CONTENT =
  /\b(?:prad\w*|energi\w*|gaz\w*|wod\w*|ogrzewan\w*|smieci\w*|odpad\w*|nieczystosci\w*|wywoz\w*|internet\w*|telewizj\w*|kablow\w*|media\w*|rachunk\w*|czynsz\w*|administracyjn\w*|eksploatacyjn\w*|wspoln\w*|co)\b/;

const INCLUSIVE_GLOBAL_PATTERNS: RegExp[] = [
  /wszystkie\s+(?:dodatkowe\s+)?(?:oplaty|koszty|media|rachunki)[^.\n]{0,28}(?:wliczone|wliczona|wliczony|w\s+cenie|zawarte|objete|ujete)/,
  /(?:wliczone|wliczona|wliczony|w\s+cenie|zawarte|objete|ujete)[^.\n]{0,22}(?:wszystkie\s+)?(?:oplaty|media|rachunki|koszty)/,
  /w\s+tym\s+(?:sa\s+)?(?:juz\s+)?(?:wszystkie\s+)?(?:oplaty|koszty|media|rachunki)/,
  /(?:cena|czynsz|najem|oplata)[^.\n]{0,28}(?:obejmuje|zawiera)[^.\n]{0,22}(?:wszystkie\s+)?(?:oplaty|media|rachunki|koszty)/,
  /(?:obejmuje|zawiera)\s+wszystkie\s+(?:oplaty|oplaty\s+dodatkowe|media|rachunki|koszty)/,
  /bez\s+(?:dodatkowych\s+|zadnych\s+)?(?:oplat|kosztow)/,
  /wszystko\s+w\s+cenie|all[- ]inclusive/,
  /(?:oplaty|oplata)\s+(?:administracyjne\s+|dodatkowe\s+)?(?:sa\s+)?wliczone\s+w\s+(?:cene|najem)/,
  /(?:media|oplaty|rachunki)\s+(?:sa\s+)?w\s+cenie\b/,
  /w\s+cenie\s+(?:najmu\s+|oferty\s+)?(?:sa\s+)?(?:wszystkie\s+)?(?:media|oplaty|rachunki)\b/,
  /(?:media|oplaty|rachunki)\s+wliczone\s+w\s+(?:czynsz|najem|cene)/
];

/** "w cenie najmu zawarty jest czynsz administracyjny" — admin included, media may still be extra. */
const ADMIN_INCLUDED_PATTERNS: RegExp[] = [
  /w\s+cenie\s+(?:najmu\s+|oferty\s+|mieszkania\s+)?(?:zawart\w*|wliczon\w*|jest|sa)\s+(?:juz\s+)?(?:czynsz|oplaty|oplata)\b/,
  /w\s+cenie\s+(?:najmu\s+|oferty\s+)?zawart\w*\s+(?:jest\s+)?(?:juz\s+)?(?:czynsz|oplaty)\b/,
  /w\s+tym\s+(?:juz\s+)?czynsz\s+administracyjny\b/,
  /czynsz\s+administracyjny\s+(?:jest\s+)?(?:juz\s+)?wliczon\w*/,
  /z\s+czynszem\s+administracyjnym/,
  /(?:czynsz|oplaty)\s+administracyjne\s+w\s+(?:cene|cenie)\s+najmu/
];

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function hasBaseKeyword(nc: string): boolean {
  return BASE_RE.test(nc);
}

function adminOutside(nc: string): RegExpMatchArray | null {
  const outside = stripParens(nc);
  return ADMIN_RE.exec(outside);
}

function nearestAmountToMatches(amounts: ParsedAmount[], nc: string, re: RegExp): ParsedAmount | null {
  if (!amounts.length) return null;
  const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
  const positions: { start: number; end: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = g.exec(nc))) positions.push({ start: m.index, end: m.index + m[0].length });
  if (!positions.length) return amounts[0];
  let best = amounts[0];
  let bestDist = Number.POSITIVE_INFINITY;
  for (const a of amounts) {
    for (const p of positions) {
      // distance between intervals
      const dist = a.end <= p.start ? p.start - a.end : a.start >= p.end ? a.start - p.end : 0;
      if (dist < bestDist) {
        bestDist = dist;
        best = a;
      }
    }
  }
  return best;
}

function nearestOutsideParenAmount(amounts: ParsedAmount[], nc: string, re: RegExp): ParsedAmount | null {
  if (!amounts.length) return null;
  const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
  const positions: { start: number; end: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = g.exec(nc))) {
    if (parenDepthAt(nc, m.index) === 0) positions.push({ start: m.index, end: m.index + m[0].length });
  }
  if (!positions.length) return amounts[0];
  let best = amounts[0];
  let bestDist = Number.POSITIVE_INFINITY;
  for (const a of amounts) {
    for (const p of positions) {
      const dist = a.end <= p.start ? p.start - a.end : a.start >= p.end ? a.start - p.end : 0;
      if (dist < bestDist) {
        bestDist = dist;
        best = a;
      }
    }
  }
  return best;
}

function detectUtilities(nc: string): string[] {
  const names: string[] = [];
  for (const u of UTILITY_RES) if (u.re.test(nc)) names.push(u.name);
  return names;
}

function joinPL(items: string[]): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} i ${items[1]}`;
  return `${items.slice(0, -1).join(', ')} i ${items[items.length - 1]}`;
}

function capFirst(s: string): string {
  return s.length ? s[0].toUpperCase() + s.slice(1) : s;
}

function hasInternet(nc: string): boolean {
  return /\b(?:internet\w*|wi-?fi)\b/.test(nc);
}

function hasTv(nc: string): boolean {
  return /\b(?:telewizj\w*|kablow\w*|tv)\b/.test(nc);
}

function isPerPerson(nc: string): { note: string; suffix: boolean } | null {
  if (/\b(?:za|na|\/)\s*os(?:ob\w*)?\b|\bna\s+osobe\b|\bza\s+osobe\b/.test(nc)) {
    return { note: 'Kwota podana za osobę.', suffix: true };
  }
  if (/\bdla\s+(?:jednej|1)\s+osoby\b/.test(nc)) {
    return { note: 'Kwota podana dla jednej osoby.', suffix: true };
  }
  if (/\bprzy\s+(?:jednej|1)\s+osobie\b/.test(nc)) {
    return { note: 'Kwota podana przy jednej osobie.', suffix: false };
  }
  return null;
}

function detectAllInclusive(nText: string): boolean {
  return INCLUSIVE_GLOBAL_PATTERNS.some((re) => re.test(nText));
}

function detectAdminIncluded(nText: string): boolean {
  return ADMIN_INCLUDED_PATTERNS.some((re) => re.test(nText));
}

/* -------------------------------------------------------------------------- */
/*  Sentence variable detection                                                 */
/* -------------------------------------------------------------------------- */

interface VariableResult {
  label: string;
  cause: string;
}

const UTILITY_LIKE_RE =
  /\b(?:media\w*|prad\w*|energi\w*|gaz\w*|wod\w*|ogrzewan\w*|smieci\w*|odpad\w*|nieczystosci\w*|wywoz\w*|internet\w*|wi-?fi|telewizj\w*|kablow\w*|tv|rachunk\w*|parking\w*|garaz\w*|miejsce\s+postojowe)\b/;

function coveredNamesFromFixed(fixed: ExtraCost[]): { names: Set<string>; genericFixed: boolean } {
  const names = new Set<string>();
  let genericFixed = false;
  for (const e of fixed) {
    if (e.key === 'parking') {
      names.add('parking');
      continue;
    }
    if (!['media', 'utilities', 'internet'].includes(e.key)) continue;
    const label = norm(e.label).replace(/\((?:za osob\w*|ryczalt[^)]*)\)/g, '').trim();
    if (label === 'media' || label === 'media ryczalt' || label === '') {
      genericFixed = true;
      continue;
    }
    for (const u of detectUtilities(label)) names.add(norm(u));
    if (/\binternet\b|\bwi-?fi\b/.test(label)) names.add('internet');
    if (/\btelewizj|\bkablow|\btv\b/.test(label)) names.add('telewizja');
  }
  return { names, genericFixed };
}

interface VariableResult {
  label: string;
  cause: string;
}

interface VariableEntry {
  label: string; // display name, '__media__' for generic media
  pos: number;
  end: number;
}

function detectVariables(ns: string, fixed: ExtraCost[], clauses: Clause[], fixedClauses: Set<string>): VariableResult[] {
  if (!ns) return [];
  if (OPTIONAL_RE.test(ns)) return [];

  // Remove negated and inclusive fragments before looking for utility names:
  // "brak dodatkowych opłat za gaz do kuchenki oraz brak dopłat za ogrzewanie" → not a variable cost.
  const nsUse = ns
    .replace(/\bbrak\b[^,;.)]*/g, ' ')
    .replace(/[^,;.()]*\b(?:w cenie|wliczon\w*)\b[^,;.()]*/g, ' ');

  if (!UTILITY_LIKE_RE.test(nsUse)) return [];

  const consRe = /\b(?:wg|wedlug)\s+(?:zuzycia|licznik\w*|wskazan)|na\s+podstawie\s+rachunk\w*|rozliczan\w*\s+wg|licznikow\w*/;
  const markerConsumption = consRe.test(ns) || (/\bzuzyci\w*/.test(ns) && /\b(?:doplat\w*|rozliczan\w*|wg|wedlug)\b/.test(ns));
  const ownRe = /\b(?:w\s+gestii\s+najemcy|we\s+wlasnym\s+zakresie|na\s+koszt\s+najemcy|oplacane\s+osobno|oplacane\s+dodatkowo|wlasnym\s+zakresie|nalezy\s+oplacac|oplacac\s+osobno)\b/;
  const ownMatch = ownRe.exec(ns);
  const markerOwn = !!ownMatch;

  let inlineExtra = false;
  const inclusionSentence = /\b(?:zawiera|obejmuje|w\s+tym|wliczon\w*|w\s+cenie|na\s+pokrycie|w\s+sklad|w\s+skład|skladnikiem)\b/.test(ns);
  if (!inclusionSentence) {
    for (const c of clauses) {
      if (!c.afterPlus) continue;
      if (fixedClauses.has(norm(c.text))) continue;
      const cn = norm(c.text);
      // "Czynsz 2000 zł + energia." / "3450 plus media" → trailing bare utility is an extra cost.
      // Covered clauses like "2500 zł + media/opłaty administracyjne 1200 zł" are already in fixed extras.
      if (/^(?:oplaty\s+za\s+|oplaty\s+)?(?:prad|gaz|energia|woda|internet|media|rachunki|oplaty)\b/.test(cn) && !/\bw\s+cenie\b|\bwliczon/.test(cn)) {
        const rest = cn.replace(/^(?:oplaty\s+za\s+|oplaty\s+)?(?:prad|gaz|energia|woda|internet|media|rachunki|oplaty)\b/, '');
        if (!/\d/.test(rest)) {
          inlineExtra = true;
          break;
        }
      }
    }
  }
  const markerAdditionally =
    /\b(?:dodatkowo\s+platn\w*|dodatkowo\s+do\s+zaplaty|doliczyc|plus\s+media|media\s+dodatkowo|oplaty\s+za\s+media|dodatkowo\s+oplat\w*|do\s+ceny\s+nalezy\s+doliczyc)\b/.test(ns) ||
    inlineExtra;
  const markerPossible = /\b(?:doplata|doplaty|mozliwa\s+doplata|ewentualna\s+doplata|doplacic)\b/.test(ns);

  if (!markerConsumption && !markerOwn && !markerAdditionally && !markerPossible) return [];

  const covered = coveredNamesFromFixed(fixed);
  const specific: VariableEntry[] = [];
  for (const u of UTILITY_RES) {
    const m = u.re.exec(nsUse);
    if (m && !covered.names.has(norm(u.name))) specific.push({ label: u.name, pos: m.index, end: m.index + m[0].length });
  }
  const inetM = /\b(?:internet\w*|wi-?fi)\b/.exec(nsUse);
  if (inetM && !covered.names.has('internet')) specific.push({ label: 'internet', pos: inetM.index, end: inetM.index + inetM[0].length });
  const tvM = /\b(?:telewizj\w*|kablow\w*|tv)\b/.exec(nsUse);
  if (tvM && !covered.names.has('telewizja')) specific.push({ label: 'telewizja', pos: tvM.index, end: tvM.index + tvM[0].length });

  const entries: VariableEntry[] = [...specific];
  if (!entries.length) {
    const mediaM = /\b(?:media\w*|rachunk\w*)\b/.exec(nsUse);
    if (mediaM && !covered.genericFixed) {
      entries.push({ label: '__media__', pos: mediaM.index, end: mediaM.index + mediaM[0].length });
    } else {
      const parkingM = /\b(?:parking\w*|garaz\w*|miejsce\s+postojowe)\b/.exec(nsUse);
      if (parkingM && !covered.names.has('parking')) {
        entries.push({ label: 'parking', pos: parkingM.index, end: parkingM.index + parkingM[0].length });
      }
    }
  }
  if (!entries.length) return [];

  const labelFor = (labels: string[]): string => {
    if (labels.length === 1 && labels[0] === '__media__') return 'Media';
    if (labels.length === 1 && labels[0] === 'parking') return 'Parking';
    return capFirst(joinPL(labels.map((l) => (l === '__media__' ? 'media' : l))));
  };

  // Mixed sentence: "prądu i gazu według zużycia oraz internet we własnym zakresie".
  // Assign each utility to the nearest cause marker (consumption vs. own responsibility).
  if (markerConsumption && markerOwn) {
    const consMatch = consRe.exec(ns) ?? /\bzuzyci\w*\b/.exec(ns);
    if (consMatch && ownMatch) {
      const markers: { kind: 'cons' | 'own'; pos: number }[] = [
        { kind: 'cons', pos: consMatch.index },
        { kind: 'own', pos: ownMatch.index }
      ];
      const groups = new Map<'cons' | 'own', VariableEntry[]>();
      for (const e of entries) {
        let bestKind: 'cons' | 'own' = 'cons';
        let bestDist = Number.POSITIVE_INFINITY;
        for (const mk of markers) {
          const dist = e.end <= mk.pos ? mk.pos - e.end : e.pos >= mk.pos ? e.pos - mk.pos : 0;
          if (dist < bestDist) {
            bestDist = dist;
            bestKind = mk.kind;
          }
        }
        const arr = groups.get(bestKind) ?? [];
        arr.push(e);
        groups.set(bestKind, arr);
      }
      const out: VariableResult[] = [];
      for (const kind of ['cons', 'own'] as const) {
        const arr = groups.get(kind);
        if (!arr?.length) continue;
        const cause = kind === 'cons' ? (markerPossible ? 'wg zużycia (możliwa dopłata)' : 'wg zużycia') : 'we własnym zakresie';
        out.push({ label: `${labelFor(arr.map((e) => e.label))} – ${cause}`, cause });
      }
      return out;
    }
  }

  let cause: string;
  if (markerConsumption) cause = markerPossible ? 'wg zużycia (możliwa dopłata)' : 'wg zużycia';
  else if (markerOwn) cause = 'we własnym zakresie';
  else if (markerAdditionally) cause = 'dodatkowo płatne';
  else if (markerPossible) cause = 'możliwa dopłata';
  else return [];

  const label = labelFor(entries.map((e) => e.label));
  return [{ label: `${label} – ${cause}`, cause }];
}

/* -------------------------------------------------------------------------- */
/*  Clause classification                                                      */
/* -------------------------------------------------------------------------- */

interface ClauseExtra {
  key: ExtraKey;
  label: string;
  amount: ParsedAmount;
  notes: string[];
}

function classifyLump(nc: string, amounts: ParsedAmount[], basePrice: number): ClauseExtra | null {
  const firstParen = nc.indexOf('(');
  if (firstParen < 0) return null;
  const content = parenContents(nc.slice(firstParen));
  if (!content) return null;
  const genericAtStart = /^(?:oplaty|oplata|media|rachunki|ryczalt|dodatkowo|dodatkowe|koszty|wydatki)\b/.test(nc);
  // Normally the amount precedes the parenthetical ("900 zł (zawiera: ...)"). A generic heading
  // may also put it after ("Opłaty dodatkowe (czynsz + media): 750 zł").
  const amountBefore = amounts.find((a) => a.start < firstParen) ?? (genericAtStart && amounts.length ? amounts[0] : undefined);
  if (!amountBefore) return null;
  // "Cena 3200 zł (w tym czynsz administracyjny 900 zł)" is a base price, not an extra.
  if (!genericAtStart) {
    const looksLikeBasePrice =
      Math.abs(amountBefore.value - basePrice) < 0.01 ||
      /^(?:cena|koszt|cena\s+mieszkania|stawka|oplata\s+za\s+wynajem|czynsz\s+najmu|najem)\b/.test(nc);
    if (looksLikeBasePrice) return null;
  }
  const parenHint = PAREN_LUMP_HINT_RE.test(content.trim());
  const contentCostKeywords = UTILITY_KEYWORDS_FOR_CONTENT.test(content);
  const contentMatches = content.match(UTILITY_KEYWORDS_FOR_CONTENT)?.length ?? 0;
  const contentHasAdmin = /\b(?:czynsz\w*|administracyjn\w*|eksploatacyjn\w*|wspoln\w*)\b/.test(content);
  const contentHasUtility =
    /\b(?:prad\w*|energi\w*|gaz\w*|wod\w*|ogrzewan\w*|smieci\w*|odpad\w*|wywoz\w*|internet\w*|telewizj\w*|kablow\w*|media\w*|rachunk\w*|co)\b/.test(content);

  const lumpLike =
    genericAtStart ||
    parenHint ||
    (contentCostKeywords && (contentHasAdmin && contentHasUtility)) ||
    contentMatches >= 2;
  if (!lumpLike) return null;

  let key: ExtraKey = 'other';
  let label = 'Opłaty dodatkowe';
  if (contentHasAdmin && contentHasUtility) {
    key = 'other';
    label = 'Czynsz administracyjny i media';
  } else if (contentHasAdmin) {
    key = 'admin';
    label = 'Czynsz administracyjny';
  } else if (contentHasUtility || /\b(?:media|rachunki|ryczalt|oplaty)\b/.test(nc)) {
    key = contentHasUtility ? 'media' : 'other';
    label = /\b(?:ryczalt|na pokrycie|zawiera|obejmuje)\b/.test(nc) ? 'Media (ryczałt)' : 'Media';
  } else if (/\b(?:media|rachunki|ryczalt)\b/.test(nc)) {
    key = 'media';
    label = /\bryczalt\b/.test(nc) ? 'Media (ryczałt)' : 'Media';
  }

  return { key, label, amount: amountBefore, notes: [] };
}

function classifyClause(clause: Clause, basePrice: number): ClauseExtra | null {
  const nc = norm(clause.text).trim();
  if (!nc) return null;
  let amounts = extractAmounts(clause.text);
  if (!amounts.length && /\b(?:czynsz\w*|administracyjn\w*|eksploatacyjn\w*|oplat\w*|media|internet|parking|garaz|prad|gaz|woda|ogrzewan\w*|smieci|odpady|ryczalt)\b/.test(nc)) {
    // Some listings omit "zł" in cost lists ("czynsz administracyjny 805,33").
    amounts = extractBareAmounts(clause.text);
  }
  if (!amounts.length) return null;

  if (ONE_TIME_RE.test(nc)) return null;

  // "Parking: 2 miejsca parkingowe w cenie najmu", "internet wliczony w cenę" → included, no extra.
  if (/\bw\s+cenie\b|\bwliczon/.test(nc) && !/dodatkowo|\bplus\b|dolicz/.test(nc)) return null;

  const adminOut = adminOutside(nc);
  const hasAnyAdmin = /administracyjn|eksploatacyjn|wspoln|fundusz\s+remontowy|administracj/.test(nc);

  // Special case: "Czynsz najmu: 3 800 zł (w tym 2 570 zł dla właściciela oraz 1 230 zł opłat administracyjnych)"
  const specialOwnerAdmin = hasAnyAdmin && /dla\s+wlasciciela/.test(nc) && /administracyjn/.test(parenContents(nc));

  if (adminOut || (specialOwnerAdmin && hasAnyAdmin)) {
    if (!adminOut && !specialOwnerAdmin) return null;
    // "Cena 3200 zł w tym czynsz administracyjny 900 zł" — the fee is already inside the base price.
    if (
      !specialOwnerAdmin &&
      !clause.afterPlus &&
      /w\s+tym/.test(nc) &&
      /^(?:cena|koszt|cena\s+mieszkania|stawka|mieszkanie|wynajem|najem)/.test(nc) &&
      !/dodatkowo|plus|dolicz/.test(nc)
    ) {
      return null;
    }
    const amount = nearestAmountToMatches(amounts, nc, ADMIN_RE);
    if (!amount) return null;
    let label = 'Czynsz administracyjny';
    if (specialOwnerAdmin) {
      label = 'Czynsz administracyjny';
    } else if (/eksploatacyjn/.test(adminOut![0]) && !/administracyjn|czynsz/.test(adminOut![0])) {
      label = 'Opłaty eksploatacyjne';
    } else if (/czesc\w*\s+wspoln|za\s+czesc/.test(nc)) {
      label = 'Opłata za części wspólne';
    } else if (/(?:do|dla)\s+(?:wspolnoty|spoldzielni)/.test(adminOut![0]) && !/administracyjn/.test(adminOut![0])) {
      label = 'Opłaty do wspólnoty';
    }
    return { key: 'admin', label, amount, notes: [] };
  }

  // Parenthetical lumps: "900 zł (zawiera: czynsz, prąd)", "ryczałt za media 500 zł (na pokrycie...)",
  // "opłaty: 600 zł (czynsz administracyjny, internet, media)".
  const lump = classifyLump(nc, amounts, basePrice);
  if (lump) {
    // "Cena wynajmu 1900 zł (zawiera media)" is a base price, not an extra.
    if (hasBaseKeyword(stripParens(nc)) && /cena\s+najmu|cena\s+wynajmu|czynsz\s+najmu|koszt\s+najmu|koszt\s+wynajmu/.test(nc)) {
      return null;
    }
    return lump;
  }

  // Base price clauses are skipped (unless they explicitly include an admin cost).
  if (hasBaseKeyword(nc)) return null;

  // Parking / garage / storage room.
  PARKING_RE.lastIndex = 0;
  if (PARKING_RE.test(nc)) {
    PARKING_RE.lastIndex = 0;
    const amount = nearestAmountToMatches(amounts, nc, PARKING_RE);
    if (amount) return { key: 'parking', label: /komorka|piwnica/.test(nc) && !/parking|garaz|postojow/.test(nc) ? 'Komórka / piwnica' : 'Parking / garaż', amount, notes: [] };
  }

  // Internet / TV.
  if (/\b(?:internet\w*|wi-?fi|telewizj\w*|kablow\w*|tv)\b/.test(nc)) {
    const inet = hasInternet(nc);
    const tv = hasTv(nc);
    INTERNET_RE.lastIndex = 0;
    const amount = nearestAmountToMatches(amounts, nc, INTERNET_RE);
    if (amount) {
      const label = inet && tv ? 'Internet i telewizja' : inet ? 'Internet' : 'Telewizja';
      return { key: 'internet', label, amount, notes: [] };
    }
  }

  // Generic lump sums: "media 300 zł", "opłaty dodatkowe 750 zł", "ryczałt za media 500 zł".
  GENERIC_LUMP_RE_G.lastIndex = 0;
  const genericMatch = GENERIC_LUMP_RE.exec(nc);
  if (genericMatch) {
    const amount = nearestAmountToMatches(amounts, nc, GENERIC_LUMP_RE);
    if (amount) {
      const word = genericMatch[1];
      const isMedia = /media|rachunki|ryczalt/.test(word);
      const isRyczalt = /ryczalt/.test(nc);
      let label: string;
      let key: ExtraKey = isMedia ? 'media' : 'other';
      if (isMedia) label = isRyczalt ? 'Media (ryczałt)' : 'Media';
      else if (/eksploatacyjn/.test(word)) label = 'Opłaty eksploatacyjne';
      else if (/miesieczn/.test(word)) label = 'Opłaty miesięczne';
      else label = 'Opłaty dodatkowe';
      if (isMedia && /\bczynsz\w*\b/.test(nc)) {
        label = 'Czynsz administracyjny i media';
        key = 'other';
      }
      // If the clause mentions specific media too, keep a readable label.
      const utils = detectUtilities(nc);
      if (isMedia && utils.length && !isRyczalt && key === 'media') label = capFirst(joinPL(utils));
      return { key, label, amount, notes: [] };
    }
  }

  // Bare "czynsz" after "+", "plus" or "dodatkowo" (e.g. "2600 zł plus czynsz 800 zł").
  if (/\bczynsz\w*\b/.test(nc)) {
    const positiveSignal = clause.afterPlus || /dodatkowo|plus|dolicz|oraz\s+czynsz|i\s+czynsz/.test(nc);
    if (positiveSignal) {
      const amount = nearestAmountToMatches(amounts, nc, /\bczynsz\w*\b/);
      if (amount) return { key: 'admin', label: 'Czynsz administracyjny', amount, notes: [] };
    }
  }

  // Individual / combined utilities.
  const utils = detectUtilities(nc);
  if (utils.length) {
    const amount = utils.length === 1 ? nearestAmountToMatches(amounts, nc, UTILITY_RES.find((u) => u.name === utils[0])!.re) : amounts[0];
    if (amount) {
      const key: ExtraKey = utils.length > 1 ? 'media' : 'utilities';
      return { key, label: capFirst(joinPL(utils)), amount, notes: [] };
    }
  }

  // "Dodatkowo 100 zł" with no category.
  if (/\b(?:dodatkowo|dodatkowy|ponadto|dolicz)\b/.test(nc)) {
    return { key: 'other', label: 'Opłaty dodatkowe', amount: amounts[0], notes: [] };
  }

  return null;
}

/* -------------------------------------------------------------------------- */
/*  Explicit totals                                                            */
/* -------------------------------------------------------------------------- */

/** Parse the first amount after a total keyword, even when the currency sign is omitted ("3450 plus media"). */
function firstLooseAmount(text: string): number | null {
  const strict = extractAmounts(text);
  if (strict.length) return strict[0].value;
  const m = new RegExp(`^[^0-9]{0,8}(${NUM})(?![\\d])`, 'u').exec(text);
  if (!m) return null;
  const tail = text.slice(m[0].length, m[0].length + 10);
  if (/^\s*(?:%|m²|m2\b|m\b|pok|os\b|osob|pieter|piętr|rok|lat)/i.test(tail)) return null;
  const value = parseNumeric(m[1]);
  return Number.isFinite(value) && value > 0 ? value : null;
}

function barePlusMediaTotals(sentence: string): number[] {
  const ns = norm(sentence);
  const totals: number[] = [];
  const re = new RegExp(`(${NUM})\\s*(?:\\+|plus)\\s*(?:media|oplaty|rachunki|czynsz)\\b`, 'gu');
  let m: RegExpExecArray | null;
  while ((m = re.exec(ns))) {
    const after = ns.slice(m.index + m[0].length, m.index + m[0].length + 30);
    // "2600 plus czynsz (ok. 800 zł)" has another amount in the remainder → not a total clause.
    if (new RegExp(`^[^\\n]{0,14}?\\(?[^\\n]{0,10}?(?:${NUM})\\s*(?:zł|zl|pln)`).test(after)) continue;
    const value = parseNumeric(m[1]);
    if (Number.isFinite(value) && value > 0) totals.push(value);
  }
  return totals;
}

function findExplicitTotals(sentences: string[]): number[] {
  const totals: number[] = [];
  for (const sentence of sentences) {
    const ns = norm(sentence);
    if (/razem\s+z\s+kaucj|wraz\s+z\s+kaucj|plus\s+kaucj/.test(ns)) continue;
    totals.push(...barePlusMediaTotals(sentence));
    const amounts = extractAmounts(sentence);
    if (!amounts.length) continue;

    // "Łączny koszt miesięczny: 3 700 zł", "Razem 1860,-", "łącznie 670 zł"
    TOTAL_BEFORE_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = TOTAL_BEFORE_RE.exec(ns))) {
      const afterIdx = m.index + m[0].length;
      const windowText = ns.slice(afterIdx, afterIdx + 40);
      if (/^\s*(?:z\s+)?(?:kaucj|prowizj)/.test(windowText)) continue;
      const winValue = firstLooseAmount(windowText);
      if (winValue != null) {
        // reject "razem z kaucją" right after the amount
        const rest = windowText.replace(/^[^0-9]{0,8}/, '');
        if (!/^[0-9\s.,]*\s*(?:z\s+)?(?:kaucj|prowizj)/.test(rest)) totals.push(winValue);
      }
    }

    // "1860,- razem" / "670 zł łącznie"
    TOTAL_AFTER_RE.lastIndex = 0;
    while ((m = TOTAL_AFTER_RE.exec(ns))) {
      const before = amounts.filter((a) => a.end <= m!.index + 1 && m!.index - a.end <= 12);
      if (before.length) totals.push(before[before.length - 1].value);
    }

    // "3450 plus media" (a monthly total excluding variable media), with currency
    for (const a of amounts) {
      const tail = ns.slice(a.end);
      if (PLUS_MEDIA_AFTER_RE.test(tail)) {
        // If another amount follows immediately in the same clause, this is a base price + itemized fees.
        const rest = tail.replace(/^\s*(?:\+|plus)\s*/, '');
        const hasLaterAmount = extractAmounts(rest).length > 0;
        if (!hasLaterAmount) totals.push(a.value);
      }
    }

    // "Czynsz najmu: 3 800 zł miesięcznie (w tym 2 570 zł dla właściciela oraz 1 230 zł opłat administracyjnych)"
    if (/czynsz\s+najmu/.test(ns) && /dla\s+wlasciciela/.test(ns) && /administracyjn/.test(ns)) {
      const parenAt = ns.indexOf('(');
      if (parenAt > 0) {
        const beforeParen = amounts.filter((a) => a.end <= parenAt);
        if (beforeParen.length) totals.push(beforeParen[beforeParen.length - 1].value);
      }
    }
  }
  return totals;
}

/** Rent amount explicitly stated in the description, if any. */
function findDescriptionBase(sentences: string[]): number | null {
  const re = /\b(?:czynsz\s+najmu|koszt\s+wynajmu|stawka\s+najmu|cena\s+najmu|odstepne(?:\s+za\s+wynajem)?|czynsz\s+(?:miesieczny\s+)?wynosi)\b/;
  for (const sentence of sentences) {
    const ns = norm(sentence);
    if (!re.test(ns)) continue;
    if (/dla\s+wlasciciela/.test(ns)) continue;
    const amounts = extractAmounts(sentence).length ? extractAmounts(sentence) : extractBareAmounts(sentence);
    if (!amounts.length) continue;
    const chosen = nearestAmountToMatches(amounts, ns, re);
    if (chosen) return chosen.value;
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/*  Main parser                                                                */
/* -------------------------------------------------------------------------- */

export interface BreakdownInput {
  basePrice: number;
  description: string | null | undefined;
  /** structured monthly extra from the portal ("Czynsz administracyjny" / OLX "Czynsz (dodatkowo)") */
  structuredRent?: number | null;
  /** portal that supplied structuredRent, used in explanatory notes */
  structuredSource?: 'olx' | 'otodom';
  /** true when description is already plain text */
  plain?: boolean;
}

export function parsePriceBreakdown(input: BreakdownInput): PriceBreakdown {
  const basePrice = round2(Math.max(0, input.basePrice || 0));
  const plain = input.plain ? (input.description ?? '') : htmlToText(input.description);
  const sentences = toSentences(plain);
  const normalizedAll = norm(plain);
  const structuredSourceName = input.structuredSource === 'olx' ? 'OLX' : 'Otodom';

  const allInclusive = detectAllInclusive(normalizedAll);
  const adminIncluded = !allInclusive && detectAdminIncluded(normalizedAll);
  const structuredRent =
    input.structuredRent != null && Number.isFinite(input.structuredRent) && input.structuredRent > 1 && input.structuredRent < basePrice * 2
      ? round2(input.structuredRent)
      : null;

  // 1. Inclusive offer: nothing extra (structured admin still respected if present).
  if (allInclusive) {
    if (structuredRent == null) {
      return {
        basePrice,
        total: basePrice,
        extras: [],
        variable: [],
        allInclusive: true,
        status: 'inclusive',
        notes: ['Wszystkie opłaty są w cenie według opisu ogłoszenia.'],
        hasStructuredRent: false
      };
    }
    return {
      basePrice,
      total: round2(basePrice + structuredRent),
      extras: [{ key: 'admin', label: 'Czynsz administracyjny', amount: structuredRent, source: 'structured' }],
      variable: [],
      allInclusive: false,
      status: 'itemized',
      notes: [`Opis sugeruje, że opłaty są w cenie, ale dane ${structuredSourceName} podają dodatkowy czynsz — przyjęto dane ${structuredSourceName}.`],
      hasStructuredRent: true
    };
  }

  const descExtras: ExtraCost[] = [];
  const notes: string[] = [];
  const variables: string[] = [];
  let status: PriceStatus = 'base-only';

  // 2. Process each sentence.
  for (const sentence of sentences) {
    const ns = norm(sentence);
    if (OPTIONAL_RE.test(ns)) {
      const optAmounts = extractAmounts(sentence);
      if (optAmounts.length && hasUtilityKeywords(ns)) {
        notes.push('Pominięto opłaty opcjonalne (poza sumą miesięczną).');
      }
      continue;
    }

    if (CONDITIONAL_EXTRA_RE.test(ns)) {
      if (extractAmounts(sentence).length) notes.push('Opłaty za kolejne osoby nie są wliczone w podaną sumę.');
      continue;
    }

    const clauses = splitClauses(sentence);
    const sentenceExtras: ExtraCost[] = [];
    const fixedClauses = new Set<string>();

    for (const clause of clauses) {
      if (isTotalOnlyClause(clause)) continue;
      const extra = classifyClause(clause, basePrice);
      if (!extra) continue;

      const nc = norm(clause.text);
      const amount = extra.amount;
      if (!amount || amount.value <= 0) continue;

      const explicitAdmin = extra.key === 'admin' || /administracyjn|wspoln|eksploatacyjn|czynsz/.test(nc);
      // A clause that merely repeats the base price (e.g. "Czynsz: 2500 zł") is not extra.
      if (!explicitAdmin && Math.abs(amount.value - basePrice) < 0.01) continue;
      if (extra.key === 'admin' && !adminOutside(nc) && !/administracyjn/.test(nc) && Math.abs(amount.value - basePrice) < 0.01) continue;

      let label = extra.label;
      const perPerson = isPerPerson(nc);
      const clauseNotes: string[] = [];
      if (perPerson) {
        if (perPerson.suffix) label = /\([^()]*\)$/.test(label) ? label.replace(/\)$/, ', za osobę)') : `${label} (za osobę)`;
        clauseNotes.push(perPerson.note);
      }
      if (amount.range) {
        clauseNotes.push(`Widełki ${amount.range[0]}–${amount.range[1]} zł; w sumie przyjęto średnią.`);
      } else if (/\b(?:ok\.?|około|okolo|circa|szacunkowo|~)\s*$/.test(ns) || new RegExp(`(?:ok\\.?|około|okolo|circa|szacunkowo|~)\\s*$`).test(nc.slice(0, 24))) {
        clauseNotes.push('Kwota przybliżona według opisu.');
      }

      const extraCost: ExtraCost = {
        key: extra.key,
        label,
        amount: amount.value,
        source: 'description',
        ...(clauseNotes.length ? { note: clauseNotes.join(' ') } : {})
      };
      sentenceExtras.push(extraCost);
      fixedClauses.add(norm(clause.text));
    }

    const variableResults = detectVariables(ns, sentenceExtras, clauses, fixedClauses);
    for (const v of variableResults) {
      if (!variables.includes(v.label)) variables.push(v.label);
    }

    for (const e of sentenceExtras) descExtras.push(e);
  }

  const explicitTotals = findExplicitTotals(sentences);

  // 3. Merge structured rent + description extras.
  let extras: ExtraCost[] = [];
  let hasStructuredRent = false;

  if (structuredRent != null) {
    hasStructuredRent = true;
    const admin: ExtraCost = { key: 'admin', label: 'Czynsz administracyjny', amount: structuredRent, source: 'structured' };
    const descAdmin = descExtras.filter((e) => e.key === 'admin');
    if (descAdmin.length) {
      const descAdminSum = round2(descAdmin.reduce((s, e) => s + e.amount, 0));
      if (Math.abs(descAdminSum - structuredRent) > Math.max(2, structuredRent * 0.02)) {
        notes.push(
          `Opis podaje inne opłaty administracyjne (${formatAmountForNote(descAdminSum)} zł) niż dane ${structuredSourceName} (${formatAmountForNote(structuredRent)} zł); przyjęto dane ${structuredSourceName}.`
        );
      }
    }
    const others = descExtras.filter((e) => e.key !== 'admin');
    // "Opłaty dodatkowe: 1700 zł" in description often duplicates the structured rent.
    const dedupedOthers = others.filter((e) => !(e.key === 'other' && Math.abs(e.amount - structuredRent) <= 1));
    extras = [admin, ...dedupedOthers];
  } else {
    if (adminIncluded) {
      const hadAdmin = descExtras.some((e) => e.key === 'admin');
      extras = dedupeExtras(descExtras.filter((e) => e.key !== 'admin'));
      notes.push(
        hadAdmin
          ? 'Czynsz administracyjny jest wliczony w cenę najmu według opisu — nie doliczono go ponownie.'
          : 'Czynsz administracyjny jest wliczony w cenę najmu według opisu.'
      );
    } else {
      extras = dedupeExtras(descExtras);
    }
  }

  // 4. Reconcile with an explicit monthly total from the description.
  if (explicitTotals.length) {
    const valid = explicitTotals.filter((t) => t > basePrice + 5 && t <= basePrice * 3.5 + 250);
    if (valid.length) {
      const currentSum = round2(extras.reduce((s, e) => s + e.amount, 0));
      // Choose the total closest to the currently known monthly total.
      valid.sort((a, b) => Math.abs(a - basePrice - currentSum) - Math.abs(b - basePrice - currentSum));
      const T = valid[0];
      const target = round2(T - basePrice);
      const threshold = Math.max(15, target * 0.03);

      if (target > currentSum + 10) {
        const diff = round2(target - currentSum);
        const structuredExtra = extras.find((e) => e.source === 'structured' && e.key === 'admin');
        if (structuredExtra) {
          structuredExtra.amount = round2(structuredExtra.amount + diff);
          notes.push(`Czynsz administracyjny uwzględnia łączną kwotę miesięczną podaną w opisie (${formatAmountForNote(T)} zł).`);
        } else {
          extras.push({
            key: 'other',
            label: 'Pozostałe opłaty (wg opisu)',
            amount: diff,
            source: 'description',
            note: 'Różnica do łącznej kwoty podanej w opisie.'
          });
          notes.push(`Uzupełniono składniki na podstawie łącznej kwoty podanej w opisie (${formatAmountForNote(T)} zł).`);
        }
      } else if (currentSum > target + threshold) {
        // The parser found more than the stated total: trust the stated total.
        const structuredExtra = extras.find((e) => e.source === 'structured' && e.key === 'admin');
        if (structuredExtra && target >= structuredExtra.amount) {
          const restOthers = extras.filter((e) => e !== structuredExtra && e.source !== 'structured');
          const otherSum = restOthers.reduce((s, e) => s + e.amount, 0);
          const remaining = round2(target - structuredExtra.amount);
          if (remaining <= 0.5) {
            extras = [structuredExtra];
          } else if (otherSum <= remaining + 5) {
            extras = [structuredExtra, ...restOthers];
            if (remaining - otherSum > 0.5) {
              extras.push({ key: 'other', label: 'Pozostałe opłaty (wg opisu)', amount: round2(remaining - otherSum), source: 'description' });
            }
          } else {
            extras = [structuredExtra];
            if (remaining > 0.5) {
              extras.push({ key: 'other', label: 'Opłaty dodatkowe (wg opisu)', amount: remaining, source: 'description' });
            }
          }
        } else {
          extras = [{ key: 'other', label: 'Opłaty dodatkowe (wg opisu)', amount: target, source: 'description' }];
        }
        notes.push(`Składniki opłat uzgodniono z łączną kwotą podaną w opisie (${formatAmountForNote(T)} zł).`);
      }
    }
  }

  // Description states a different rent than the listing price field: make it visible.
  const descBase = findDescriptionBase(sentences);
  if (descBase != null && Math.abs(descBase - basePrice) > Math.max(50, basePrice * 0.05)) {
    notes.push(
      `Opis podaje czynsz najmu ${formatAmountForNote(descBase)} zł, a cena ogłoszenia to ${formatAmountForNote(basePrice)} zł — sprawdź aktualną stawkę.`
    );
  }

  // 5. Dedupe and finalize.
  extras = dedupeExtras(extras).map((e) => ({ ...e, amount: round2(e.amount) }));
  const filteredExtras = extras.filter((e) => e.amount > 0.004);
  const variable = dedupeVariables(variables, filteredExtras);
  const total = round2(basePrice + filteredExtras.reduce((s, e) => s + e.amount, 0));

  for (const e of filteredExtras) if (e.note) notes.push(e.note);
  const uniqueNotes = [...new Set(notes)].slice(0, 8);

  if (filteredExtras.length === 0 && variable.length === 0) {
    status = 'base-only';
  } else {
    status = 'itemized';
  }

  return {
    basePrice,
    total,
    extras: filteredExtras,
    variable,
    allInclusive: false,
    status,
    notes: uniqueNotes,
    hasStructuredRent
  };
}

/* -------------------------------------------------------------------------- */
/*  Post-processing helpers                                                    */
/* -------------------------------------------------------------------------- */

function hasUtilityKeywords(ns: string): boolean {
  return UTILITY_KEYWORDS_FOR_CONTENT.test(ns) || /\b(?:parking\w*|garaz\w*|miejsce\s+postojowe)\b/.test(ns);
}

function formatAmountForNote(n: number): string {
  return new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 2 }).format(n);
}

function isTotalOnlyClause(clause: Clause): boolean {
  const nc = norm(clause.text);
  const amounts = extractAmounts(clause.text);
  if (!amounts.length) return false;

  // "Łączny koszt miesięczny: 3700 zł (...)" — pure total clause.
  TOTAL_BEFORE_RE.lastIndex = 0;
  const tb = TOTAL_BEFORE_RE.exec(nc);
  if (tb && tb.index <= 4) return true;

  // "internet 20 zł - łącznie 670 zł" — has a category and its own amount before the total: keep parsing it.
  const totalAfter = /(?:^|[\s\-–—])(?:lacznie|łącznie|razem)\b/.exec(nc);
  if (totalAfter) {
    const priorText = nc.slice(0, totalAfter.index);
    const priorCategory = GENERIC_LUMP_RE.test(priorText) || PARKING_RE.test(priorText) || INTERNET_RE.test(priorText) || ADMIN_RE.test(priorText) || detectUtilities(priorText).length > 0;
    GENERIC_LUMP_RE_G.lastIndex = 0;
    PARKING_RE.lastIndex = 0;
    INTERNET_RE.lastIndex = 0;
    ADMIN_RE_G.lastIndex = 0;
    if (!priorCategory) return true;
    const priorAmounts = amounts.filter((a) => a.end <= totalAfter.index + 1);
    if (!priorAmounts.length) return true;
  }

  // "3450 plus media" (bare number, no currency, nothing else in the clause).
  if (/^\s*\d[\d\s.,]*\s*(?:\+|plus)\s*(?:media|oplaty|opłaty|rachunki|czynsz)\s*[.!]?\s*$/.test(clause.text)) return true;

  // "3450 plus media" (no additional amount and no category amount in this clause).
  for (const a of amounts) {
    const tail = nc.slice(a.end);
    if (PLUS_MEDIA_AFTER_RE.test(tail)) {
      const rest = tail.replace(/^\s*(?:\+|plus)\s*/, '');
      if (!extractAmounts(rest).length) {
        // "2600 plus czynsz (ok 800 zł)" contains an amount inside the parentheses in the rest → handled above.
        return true;
      }
    }
  }
  return false;
}

function dedupeExtras(list: ExtraCost[]): ExtraCost[] {
  const out: ExtraCost[] = [];
  for (const e of list) {
    const sameLabel = out.find((x) => x.key === e.key && norm(x.label) === norm(e.label));
    if (sameLabel) continue;
    // "Czynsz administracyjny 600" + "Czynsz administracyjny i media 600" duplicates
    const dupAmountOther = out.find((x) => Math.abs(x.amount - e.amount) < 0.01 && x.key !== e.key && (x.key === 'other' || e.key === 'other') && /czynsz|oplat/i.test(x.label) && /czynsz|oplat/i.test(e.label));
    if (dupAmountOther) {
      if (e.key === 'admin' && dupAmountOther.key !== 'admin') {
        const idx = out.indexOf(dupAmountOther);
        out[idx] = e;
      }
      continue;
    }
    out.push(e);
  }
  return out;
}

function variableFingerprint(v: string): { cause: string; names: Set<string> } {
  const [baseRaw, ...causeParts] = v.split('–');
  const base = norm(baseRaw);
  const cause = norm(causeParts.join('–')).trim();
  const names = new Set<string>();
  for (const u of detectUtilities(base)) names.add(norm(u));
  if (/\binternet\b|\bwi-?fi\b/.test(base)) names.add('internet');
  if (/\btelewizj|\bkablow|\btv\b/.test(base)) names.add('telewizja');
  if (/\bparking|\bgaraz|\bmiejsce postojowe/.test(base)) names.add('parking');
  if (!names.size && /\bmedia\b|\brachunk/.test(base)) names.add('__media__');
  return { cause, names };
}

function isSubset(a: Set<string>, b: Set<string>): boolean {
  if (a.size === 0) return false;
  for (const x of a) if (!b.has(x)) return false;
  return true;
}

function dedupeVariables(variables: string[], extras: ExtraCost[]): string[] {
  const out: string[] = [];
  const prints: { cause: string; names: Set<string> }[] = [];
  for (const v of variables) {
    const nv = norm(v);
    const fixedNames = extras.map((e) => norm(e.label));
    const base = nv.split('–')[0].trim();
    if (base && fixedNames.some((f) => f === base) && !base.includes(',')) continue;
    const fp = variableFingerprint(v);
    const idx = prints.findIndex((p) => p.cause === fp.cause && (isSubset(fp.names, p.names) || isSubset(p.names, fp.names)));
    if (idx >= 0) {
      // Same cause and overlapping utilities: keep the more specific superset label.
      if (isSubset(prints[idx].names, fp.names)) {
        out[idx] = v;
        prints[idx] = fp;
      }
      continue;
    }
    if (out.some((x) => norm(x) === nv)) continue;
    out.push(v);
    prints.push(fp);
  }
  return out.slice(0, 5);
}

/** Convenience helper for UI copy. */
export function priceStatusLabel(b: PriceBreakdown): string {
  if (b.status === 'inclusive') return 'Wszystko w cenie';
  if (b.status === 'base-only') return 'Tylko najem — sprawdź opłaty';
  return 'Cena z opłatami';
}
