const PHONE_CONTEXT_RE =
  /(?:tel\.?|telefon\w*|kom\.?|komork\w*|komórk\w*|zadzwo[nń]\w*|dzwo[nń]\w*|kontakt\w*|call|mobile|mob\.?|whatsapp|nr\.?\s*tel)/gi;

const AREA_CODES = new Set([
  '12', '13', '14', '15', '16', '17', '18', '22', '23', '24', '25', '29', '32', '33', '34', '41', '42', '43', '44', '46', '48',
  '52', '54', '55', '56', '58', '59', '61', '62', '63', '65', '67', '68', '71', '74', '75', '76', '77', '81', '82', '83', '84',
  '85', '86', '87', '89', '91', '94', '95'
]);

function contextPositions(text: string): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  PHONE_CONTEXT_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = PHONE_CONTEXT_RE.exec(text))) out.push({ start: m.index, end: m.index + m[0].length });
  return out;
}

function hasPhoneContext(contexts: { start: number; end: number }[], start: number, end: number): boolean {
  return contexts.some((c) => (c.end <= start && start - c.end <= 55) || (c.start >= end && c.start - end <= 25));
}

function digitCount(s: string): number {
  return (s.match(/\d/g) ?? []).length;
}

function isPriceLike(text: string, end: number): boolean {
  const tail = text.slice(end, end + 8);
  return /^\s*(?:zł|zl|pln|złotych|m²|m2|%|,-)/i.test(tail);
}

function charBeforeIsDigit(text: string, start: number): boolean {
  let i = start - 1;
  while (i >= 0 && (text[i] === ' ' || text[i] === '\u00a0')) i--;
  return i >= 0 && /[\d]/.test(text[i]);
}

function validMobile(digits: string): boolean {
  if (!/^[4-8]\d{8}$/.test(digits)) return false;
  if (/^(\d)\1{8}$/.test(digits)) return false;
  // Reject common numeric strings: 500 000 000, 600 000 000, 800 000 000 (often prices/round figures)
  if (/^[45678]0{2}0{3}0{3}$/.test(digits)) return false;
  return true;
}

/** Extract Polish phone numbers from plain text. Returns display-formatted numbers. */
export function extractPhones(input: string | null | undefined): string[] {
  const text = (input ?? '').replace(/\u00a0/g, ' ');
  if (!text) return [];
  const contexts = contextPositions(text);
  const found = new Map<string, string>();

  // Mobiles: +48 500 600 700 / 500-600-700 / 500600700 / (with optional context)
  const mobileRe = /(?<![\d+])(?:\+?\s?48[\s.-]?)?\(?([4-8]\d{2})\)?[\s.-]?(\d{3})[\s.-]?(\d{3})(?!\d)/g;
  let m: RegExpExecArray | null;
  while ((m = mobileRe.exec(text))) {
    const raw = m[0];
    const start = m.index;
    const end = start + raw.length;
    if (charBeforeIsDigit(text, start) || isPriceLike(text, end)) continue;
    const digits = `${m[1]}${m[2]}${m[3]}`;
    if (!validMobile(digits)) continue;
    // Avoid grabbing fragments of longer digit groups separated by spaces (e.g. "1 500 600 700").
    const prefix = text.slice(Math.max(0, start - 4), start);
    if (/\d[\s.-]?$/.test(prefix) && !/tel|kom|mob/i.test(prefix)) continue;
    const hasPrefix = /^\+?\s?48/.test(raw) || /^\(/.test(raw);
    const hasSeparators = /[\s.-]/.test(raw.slice(-9));
    const hasCtx = hasPhoneContext(contexts, start, end);
    if (!hasPrefix && !hasSeparators && !hasCtx) continue;
    if (!hasCtx && !hasPrefix && !/(?:\d{3}[\s.-]\d{3}[\s.-]\d{3}|\d{3}-\d{3}-\d{3})/.test(raw)) continue;
    const formatted = `${m[1]} ${m[2]} ${m[3]}`;
    found.set(digits, formatted);
  }

  // Landlines: 22 123 45 67 / (22) 123-45-67 / +48 22 123 45 67
  const landlineRe = /(?<![\d+])(?:\+?\s?48[\s.-]?)?\(?(\d{2})\)?[\s.-](\d{3})[\s.-](\d{2})[\s.-](\d{2})(?!\d)/g;
  while ((m = landlineRe.exec(text))) {
    const raw = m[0];
    const start = m.index;
    const end = start + raw.length;
    if (charBeforeIsDigit(text, start) || isPriceLike(text, end)) continue;
    if (!AREA_CODES.has(m[1])) continue;
    const digits = `${m[1]}${m[2]}${m[3]}${m[4]}`;
    const hasPrefix = /^\+?\s?48/.test(raw);
    const hasParens = /\(/.test(raw);
    const hasCtx = hasPhoneContext(contexts, start, end);
    if (!hasPrefix && !hasParens && !hasCtx) continue;
    if (text.slice(end, end + 12).includes('NIP')) continue;
    found.set(digits, `${m[1]} ${m[2]} ${m[3]} ${m[4]}`);
  }

  return [...found.values()].slice(0, 4);
}

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

/** Extract e-mail addresses (including simple bracket obfuscations like name (at) domain (dot) pl). */
export function extractEmails(input: string | null | undefined): string[] {
  if (!input) return [];
  const deobfuscated = input
    .replace(/\s*[\(\[\{]\s*(?:at|małpa|malpa|@)\s*[\)\]\}]\s*/gi, '@')
    .replace(/\s*[\(\[\{]\s*(?:dot|kropka)\s*[\)\]\}]\s*/gi, '.');
  const found = new Set<string>();
  EMAIL_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = EMAIL_RE.exec(deobfuscated))) {
    const email = m[0].replace(/[.,;:]+$/, '').toLowerCase();
    if (email.length > 80) continue;
    if (/\.(?:png|jpe?g|webp|gif|svg)$/i.test(email)) continue;
    found.add(email);
  }
  return [...found].slice(0, 3);
}

/** Detect masked phone numbers such as "50*******05". */
export function hasMaskedPhone(input: string | null | undefined): boolean {
  if (!input) return false;
  return /(?:\+?\d[\d\s-]{0,4})?\*{3,}\d{2,3}/.test(input) || /\d{2,3}\*{4,}/.test(input);
}
