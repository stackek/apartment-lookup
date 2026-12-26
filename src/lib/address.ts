import type { ListingAddress } from './types';
import { cleanText, norm } from './text';

const STREET_PREFIX: Record<string, string> = {
  ul: 'ul.',
  ulica: 'ul.',
  ulicy: 'ul.',
  ulic: 'ul.',
  al: 'al.',
  aleja: 'al.',
  aleje: 'al.',
  alei: 'al.',
  pl: 'pl.',
  plac: 'pl.',
  placu: 'pl.',
  os: 'os.',
  osiedle: 'os.',
  osiedlu: 'os.',
  rondo: 'rondo',
  bulwar: 'bulwar',
  bulwary: 'bulwar'
};

const STREET_RE =
  /\b(ul(?:ica|icy)?|al(?:eja|eje|alei)?|pl(?:ac|acu)?|os(?:iedle|iedlu)?|rondo|bulwar\w*)(?:\.\s*|\s+)([A-ZĄĆĘŁŃÓŚŹŻ](?:[\p{L}'’-]+|\.)(?:\s+[A-ZĄĆĘŁŃÓŚŹŻ][\p{L}'’.-]*){0,2})(?:\s+(\d{1,4}[A-Za-z]?(?:\s*\/\s*\d{1,3}[A-Za-z]?)?))?/gu;

const LOCATION_HINT_RE =
  /(?:przy|położon\w*|zlokalizowan\w*|znajduje\s+się|mieści\s+się|adres|wynajm\w*|lokalizacja|okolice)/gi;

const TITLE_STREET_STOPLIST = new Set(
  `mieszkanie mieszkania pokoje pokoj kawalerka kawalerki wynajme wynajmiesz kawalerki apartament apartamenty nowe nowy nowa wynajmę wynajem wynajmujemy do od metro centrum okazja bez pietro pierwsze drugie trzecie czwarte ostatnie przestronne przestronny sloneczne umeblowane duze male nowoczesne komfortowe luksusowe ciche zadbane przytulne wyjatkowe wygodne dwupoziomowe parterowe pietrowe przestronne sloneczne umeblowane odnowione po remoncie pelni blisko dobra lokalizacja cena szybki internet klimat super pilne pilnie promocja bezposrednio mieszkania dom lipiec zaraz dostepne dostepny sprzedam zamienie stancja studio dwupokojowe trzypokojowe jednopokojowe czteropokojowe 2-pokojowe 3-pokojowe 4-pokojowe 2pokoje 3pokoje`.split(
    /\s+/
  )
);

const ADDRESS_NUMBER_RE = /\s+\d{1,4}[A-Z]?(?:\/\d{1,3}[A-Z]?)?$/;

interface StreetHit {
  prefix: string;
  name: string;
  number: string | null;
  index: number;
}

function normalizeNumber(num: string | null | undefined): string | null {
  if (!num) return null;
  const n = num.replace(/\s+/g, '').replace('/', '/').toUpperCase();
  return /^\d{1,4}[A-Z]?(?:\/\d{1,3}[A-Z]?)?$/.test(n) ? n : null;
}

function titleCaseStreet(name: string): string {
  return name
    .split(/\s+/)
    .map((w) => {
      if (/^[IVXLCDM]+$/.test(w)) return w;
      if (/^[A-ZĄĆĘŁŃÓŚŹŻ]/.test(w)) return w;
      return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    })
    .join(' ');
}

function fixUnitLetter(text: string): string {
  return text.replace(/(\d)([a-z])(?=$|[\s,/])/gi, (_m, digit: string, letter: string) => digit + letter.toUpperCase());
}

function defaultPrefixFor(text: string): string {
  if (/^(?:aleje|aleja|alei)\b/i.test(text)) return 'al.';
  if (/^plac\b/i.test(text)) return 'pl.';
  if (/^osiedle\b/i.test(text)) return 'os.';
  if (/^rondo\b/i.test(text)) return 'rondo';
  if (/^bulwar/i.test(text)) return 'bulwar';
  return 'ul.';
}

export function normalizeStreet(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let text = cleanText(raw);
  if (!text) return null;
  text = text.replace(/^(UL|AL|PL|OS)\.\s+/i, (_match, prefix: string) => `${STREET_PREFIX[prefix.toLowerCase()] ?? 'ul.'} `);
  STREET_RE.lastIndex = 0;
  const m = STREET_RE.exec(text);
  STREET_RE.lastIndex = 0;
  if (m) {
    const p = norm(m[1]).replace(/\.$/, '');
    const prefix = STREET_PREFIX[p] ?? 'ul.';
    const name = titleCaseStreet(m[2]);
    const num = normalizeNumber(m[3]);
    return fixUnitLetter(`${prefix} ${name}${num ? ` ${num}` : ''}`);
  }
  if (/^[\p{L}'’.-]+(?:[\s-]+[\p{L}'’.-]+){0,4}(?:\s+\d{1,4}[A-Za-z]?(?:\/\d{1,3}[A-Za-z]?)?)?$/u.test(text)) {
    return fixUnitLetter(`${defaultPrefixFor(text)} ${titleCaseStreet(text)}`);
  }
  return text;
}

function findStreetHits(text: string): StreetHit[] {
  const hits: StreetHit[] = [];
  STREET_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = STREET_RE.exec(text))) {
    const p = norm(m[1]).replace(/\.$/, '');
    const prefix = STREET_PREFIX[p] ?? 'ul.';
    const name = titleCaseStreet(m[2]);
    const num = normalizeNumber(m[3]);
    if (['ulica', 'aleja', 'plac', 'osiedle', 'rondo'].includes(norm(name))) continue;
    hits.push({ prefix, name: fixUnitLetter(name), number: num, index: m.index });
  }
  return hits;
}

function hintBoost(text: string, index: number): number {
  const before = text.slice(Math.max(0, index - 90), index);
  LOCATION_HINT_RE.lastIndex = 0;
  return LOCATION_HINT_RE.test(before) ? 1 : 0;
}

function extractFromText(text: string): { street: string; hasNumber: boolean } | null {
  if (!text) return null;
  const hits = findStreetHits(text);
  if (hits.length) {
    let best = hits[0];
    let bestScore = -Infinity;
    for (const h of hits) {
      const score = (h.number ? 2 : 0) + hintBoost(text, h.index);
      if (score > bestScore) {
        best = h;
        bestScore = score;
      }
    }
    return { street: `${best.prefix} ${best.name}${best.number ? ` ${best.number}` : ''}`, hasNumber: !!best.number };
  }
  // Conservative fallback for title-only addresses like "Mieszkanie Różyckiego 26, okolice..."
  const title = text.split('\n')[0] ?? '';
  const titleRe = /\b([A-ZĄĆĘŁŃÓŚŹŻ][\p{L}'’-]{2,})\s+(\d{1,3}[A-Z]?(?:\/\d{1,2})?)\b/gu;
  let m: RegExpExecArray | null;
  while ((m = titleRe.exec(title))) {
    const word = norm(m[1]);
    if (TITLE_STREET_STOPLIST.has(word)) continue;
    if (/^(?:m2|pok|os|zl|pln)$/.test(word)) continue;
    return { street: `ul. ${titleCaseStreet(m[1])} ${m[2].toUpperCase()}`, hasNumber: true };
  }
  return null;
}

function appendNumberFromText(street: string, text: string): string {
  if (ADDRESS_NUMBER_RE.test(street)) return street;
  const m = /^(?:ul\.|al\.|pl\.|os\.|rondo|bulwar)\s+(.+)$/.exec(street);
  if (!m) return street;
  const words = norm(m[1]).split(/\s+/).filter((w) => w.length >= 4);
  const normText = norm(text);
  // Try the first and last words of multi-word street names (inflected street names:
  // "Łucka" → "Łuckiej 15", "Lentza" → "Lentza 35", "Skorochód-Majewskiego" → "Skorochód-Majewskiego 8").
  const candidates = [...new Set([words[0], words[words.length - 1]].filter(Boolean))];
  for (const word of candidates) {
    if (!word) continue;
    const stem = word.slice(0, Math.min(5, Math.max(4, Math.floor(word.length * 0.6))));
    if (!/^[a-z]{3,}$/.test(stem)) continue;
    const re = new RegExp(`\\b${stem}[a-z-]*\\s+(\\d{1,4}[a-z]?(?:\\s*\\/\\s*\\d{1,3}[a-z]?)?)`, 'u');
    const found = re.exec(normText);
    if (!found) continue;
    const num = normalizeNumber(found[1]);
    if (num) return `${street} ${num}`;
  }
  return street;
}

export function buildDisplayAddress(street: string | null, district: string | null, city: string): string {
  const parts: string[] = [];
  if (street) parts.push(street);
  const d = district && norm(district) !== norm(city) ? district : null;
  if (d) parts.push(d);
  if (city) parts.push(city);
  return parts.join(', ');
}

export interface AddressInput {
  title: string;
  description: string;
  structuredStreet?: string | null;
  structuredNumber?: string | null;
  city: string;
  district?: string | null;
  region?: string | null;
}

/** Collect the most precise address available from structured data, title and description. */
export function extractAddress(input: AddressInput): ListingAddress {
  const city = input.city || '';
  const district = input.district || null;
  const region = input.region || null;
  const text = `${input.title}\n${input.description}`;

  let street: string | null = null;
  let source: ListingAddress['source'] = 'area';
  let hasNumber = false;

  if (input.structuredStreet) {
    const base = normalizeStreet(input.structuredStreet);
    if (base) {
      street = input.structuredNumber ? appendStructuredNumber(base, input.structuredNumber) : appendNumberFromText(base, text);
      source = 'structured';
      hasNumber = ADDRESS_NUMBER_RE.test(street);
    }
  }

  if (!street) {
    const hit = extractFromText(text);
    if (hit) {
      street = hit.street;
      source = 'description';
      hasNumber = hit.hasNumber;
    }
  }

  const precision: ListingAddress['precision'] = street ? (hasNumber || source === 'structured' ? 'exact' : 'approx') : 'area';
  return {
    street,
    city,
    district,
    region,
    precision,
    source,
    display: buildDisplayAddress(street, district, city)
  };
}

function appendStructuredNumber(street: string, number: string | null | undefined): string {
  const num = normalizeNumber(number);
  if (!num) return street;
  if (ADDRESS_NUMBER_RE.test(street)) return street;
  return `${street} ${num}`;
}

export function addressPrecisionLabel(address: ListingAddress): string {
  if (address.precision === 'exact') return 'adres z ogłoszenia';
  if (address.precision === 'approx') return 'ulica bez numeru';
  return 'tylko okolica';
}
