const DIACRITICS: Record<string, string> = {
  ą: 'a',
  ć: 'c',
  ę: 'e',
  ł: 'l',
  ń: 'n',
  ó: 'o',
  ś: 's',
  ź: 'z',
  ż: 'z',
  Ą: 'a',
  Ć: 'c',
  Ę: 'e',
  Ł: 'l',
  Ń: 'n',
  Ó: 'o',
  Ś: 's',
  Ź: 'z',
  Ż: 'z'
};

/** lowercase + remove Polish diacritics (for matching only, never for display) */
export function norm(input: string): string {
  return input
    .replace(/[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/g, (c) => DIACRITICS[c] ?? c)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/** lowercase, diacritics kept, whitespace collapsed */
export function cleanText(input: string): string {
  return input.replace(/\s+/g, ' ').trim();
}

/** URL-safe ASCII slug used for portal locations (e.g. "Nowy Sącz" -> "nowy-sacz"). */
export function slugify(input: string): string {
  return norm(input)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  oacute: 'ó',
  Oacute: 'Ó',
  aacute: 'á',
  eacute: 'é',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  zloty: 'zł',
  copy: '©',
  reg: '®',
  bdquo: '„',
  ldquo: '“',
  rdquo: '”',
  laquo: '«',
  raquo: '»',
  bull: '•',
  middot: '·'
};

export function decodeEntities(input: string): string {
  return input.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]+);/g, (match, body: string) => {
    if (body[0] === '#') {
      const hex = body[1] === 'x' || body[1] === 'X';
      const code = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) return String.fromCodePoint(code);
      return match;
    }
    return NAMED_ENTITIES[body] ?? match;
  });
}

/** Convert an HTML fragment (or plain text) to readable multi-line plain text. */
export function htmlToText(input: string | null | undefined): string {
  if (!input) return '';
  let html = String(input);
  html = html.replace(/<\s*(script|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, ' ');
  html = html.replace(/<\s*br\s*\/?>/gi, '\n');
  html = html.replace(/<\s*li[^>]*>/gi, '\n• ');
  html = html.replace(/<\s*\/\s*(p|div|li|ul|ol|h[1-6]|tr|section|article|blockquote)\s*>/gi, '\n');
  html = html.replace(/<\s*(p|div|ul|ol|h[1-6]|tr|section|article|blockquote)[^>]*>/gi, '\n');
  html = html.replace(/<[^>]+>/g, ' ');
  html = decodeEntities(html);
  html = html.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ');
  const lines = html
    .split('\n')
    .map((line) => line.replace(/[ \t\f\v]+/g, ' ').replace(/\s+$/g, '').replace(/^\s+/g, ''))
    .filter((line, index, arr) => line.length > 0 || (index > 0 && arr[index - 1]?.length > 0));
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Remove tracking query params, hash and fragments from original offer URLs. */
export function canonicalOfferUrl(raw: string): string {
  try {
    const url = new URL(raw, 'https://www.olx.pl');
    const keep = new URLSearchParams();
    // No tracking parameters are needed to open a listing on OLX or Otodom.
    url.search = keep.toString();
    url.hash = '';
    return url.toString();
  } catch {
    return raw.split('#')[0].split('?')[0];
  }
}

/** Normalized search text used by keyword filter. */
export function searchableText(parts: (string | null | undefined)[]): string {
  return norm(parts.filter(Boolean).join(' \n '))
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeTitleForCompare(title: string): string {
  return norm(title)
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function diceCoefficient(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const bigrams = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i++) {
    const bg = a.slice(i, i + 2);
    bigrams.set(bg, (bigrams.get(bg) ?? 0) + 1);
  }
  let overlap = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const bg = b.slice(i, i + 2);
    const count = bigrams.get(bg) ?? 0;
    if (count > 0) {
      bigrams.set(bg, count - 1);
      overlap++;
    }
  }
  return (2 * overlap) / (a.length - 1 + b.length - 1);
}


const NON_APARTMENT_START_RE =
  /^\s*(zakwaterowanie|magazyn|schowek|komórk\w* lokatorsk\w*|komork\w* lokatorsk\w*|miejsce postojowe|miejsce w garażu|garaż|garaz|box|przechowalnia|piwnica|strych|pokój|pokoje|pokoj|hostel|łóżko|lozko)\b/i;
const ROOM_ONLY_RE = /\b(?:pokój dla|pokoje dla|pokoj dla|pokoje do wynajęcia|wynajm[ęe]\s+pokoje?|wynajem\s+pokoi|pokoji|apartament\w*\s+dla\s+student\w*|pokoje?\s+dla\s+pracownik\w*|hostel\w*|przechowalnia|łóżko|lozko|miejsce\s+w\s+pokoju|pokój\s+w\s+hotelu)\b/i;
const WORKER_HOUSING_RE = /\b(?:pracownicz\w*|dla\s+pracownik\w*)\b/i;
const FOREIGN_ROOM_RE = /(?:жиль[яеё]|жилье|житл\w*|комнат\w*|кімнат\w*|койко\w*|ліжк\w*|покої|аренд\w*|оренд\w*|подобов\w*|долгосрочн\w*|краткосрочн\w*|посуточн\w*|сдам|снять|здам)/i;
const SHARED_FLAT_RE = /\b(?:współlokator\w*|wspollokator\w*|flatmates?|roommates?|rooms?\s+for\s+rent|double\s+room|single\s+room|private\s+room|shared\s+room|bed\s+in\s+a?\s*room|dostępne\s+(?:\d+|dwa|trzy|cztery)\s+pokoje|wolne\s+pokoje|wolny\s+pokój|wolny\s+pokoj|wynajm[ęe]\s+pokój|wynajem\s+pokoju|pokój\s+w\s+mieszkaniu)\b/i;
const SHORT_TERM_RE = /\b(?:weekend\w*|nocleg\w*|na\s+noc|short[- ]term|krótkoterminow\w*|krotkoterminow\w*|na\s+dob[ęe]|na\s+doby|za\s+godzin\w*|na\s+godziny|dziennie|za\s+dzie[nń]|noc)\b/i;

/**
 * Heuristic guard against non-apartment ads that occasionally appear in the "mieszkania/wynajem"
 * category (storage rooms, parking spaces, single rooms, hostels).
 */
export function isLikelyApartment(title: string, area: number | null | undefined, basePrice?: number | null): boolean {
  if (area != null && area < 12) return false;
  // Whole flats are not rented for less than ~12 zł/m² or under ~950 zł in Poland; such ads are usually per-person beds.
  if (basePrice != null && basePrice > 0) {
    if (basePrice < 950) return false;
    if (area != null && area >= 25 && basePrice / area < 12) return false;
  }
  const t = title.trim();
  if (!t) return true;
  if (ROOM_ONLY_RE.test(t) || WORKER_HOUSING_RE.test(t) || FOREIGN_ROOM_RE.test(t) || SHORT_TERM_RE.test(t) || SHARED_FLAT_RE.test(t)) return false;
  const hasApartmentWord = /\b(?:mieszkani\w*|kawaler\w*|apartament\w*|studio|penthouse|loft)\b/i.test(t);
  // Singular "pokój" is a single room, not a whole flat (unless the title clearly says "mieszkanie ... pokój").
  if (/\bpok(?:ó|o)j\b/i.test(t) && !hasApartmentWord) return false;
  if (/\b(?:pokoje|pokoi)\s+(?:do\s+wynaj[ęe]cia|na\s+wynajem|w\s+wynajmie)\b/i.test(t) && !hasApartmentWord) return false;
  if (NON_APARTMENT_START_RE.test(t)) {
    // "Pokój" / "Pokoje" at the start are rooms, unless the title clearly describes a whole flat.
    if (/^\s*(?:pokój|pokoje|pokoj)\b/i.test(t) && /\b(?:mieszkanie|kawalerka|apartament)\b/i.test(t) && !/\b(?:pokój dla|pokoje dla)\b/i.test(t)) {
      return true;
    }
    return false;
  }
  return true;
}
