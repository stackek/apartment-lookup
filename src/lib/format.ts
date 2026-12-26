export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

const plnInteger = new Intl.NumberFormat('pl-PL', {
  style: 'currency',
  currency: 'PLN',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0
});

const plnExact = new Intl.NumberFormat('pl-PL', {
  style: 'currency',
  currency: 'PLN',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

/** 3400 -> "3 400 zł", 3505.67 -> "3 505,67 zł" */
export function formatPLN(value: number, opts: { round?: boolean } = {}): string {
  if (!Number.isFinite(value)) return '—';
  if (opts.round || Math.abs(value - Math.round(value)) < 0.005) return plnInteger.format(Math.round(value));
  return plnExact.format(value);
}

/** Compact price for map markers */
export function formatPLNCompact(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const rounded = Math.round(value);
  if (rounded >= 10000) return `${new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 1 }).format(rounded / 1000)} tys. zł`;
  return `${new Intl.NumberFormat('pl-PL').format(rounded)} zł`;
}

const numberFmt = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 2 });

export function formatNumber(value: number): string {
  return numberFmt.format(value);
}

export function formatArea(area: number | null | undefined): string {
  if (area == null || !Number.isFinite(area)) return '—';
  return `${numberFmt.format(area)} m²`;
}

export function pluralPL(count: number, one: string, few: string, many: string): string {
  const n = Math.abs(count);
  if (n === 1) return one;
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14)) return few;
  return many;
}

export function formatRooms(rooms: number | null | undefined): string {
  if (rooms == null) return 'Liczba pokoi nieznana';
  return `${rooms} ${pluralPL(rooms, 'pokój', 'pokoje', 'pokoi')}`;
}

export function formatRoomsShort(rooms: number | null | undefined): string {
  if (rooms == null) return '—';
  return formatRooms(rooms);
}

export function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${numberFmt.format(km)} km`;
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

const dateFmt = new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'short', year: 'numeric' });

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return dateFmt.format(d);
}

export function toTelHref(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) return `tel:${digits}`;
  if (digits.length === 9) return `tel:+48${digits}`;
  if (digits.startsWith('48') && digits.length === 11) return `tel:+${digits}`;
  return `tel:${digits}`;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Parse human-entered price/area value; empty or invalid -> null */
export function parseOptionalNumber(input: string | number | null | undefined): number | null {
  if (input == null) return null;
  if (typeof input === 'number') return Number.isFinite(input) && input >= 0 ? Math.round(input) : null;
  const cleaned = input.replace(/\s/g, '').replace(',', '.').replace(/[^\d.]/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

export const MAX_RADIUS_KM = 500;
export const OLX_RADIUS_STEPS = [2, 5, 10, 15, 20, 30, 50, 75, 100] as const;
export const OTODOM_RADIUS_STEPS = [5, 10, 15, 25, 50, 75] as const;

/**
 * Pick the portal's supported radius bucket covering the requested radius.
 * Above the portal maximum the search must be widened to the whole country and filtered locally.
 */
export function radiusSearchScope(
  radiusKm: number | null | undefined,
  steps: readonly number[]
): { bucket: number; widen: boolean } | null {
  if (radiusKm == null || !Number.isFinite(radiusKm) || radiusKm <= 0 || !steps.length) return null;
  const max = steps[steps.length - 1];
  if (radiusKm > max) return { bucket: max, widen: true };
  return { bucket: steps.find((step) => step >= radiusKm) ?? max, widen: false };
}

/** Parse a location tolerance radius in km (0.1–500, decimals allowed); empty/invalid -> null */
export function parseRadiusKm(input: string | number | null | undefined): number | null {
  if (input == null) return null;
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input <= 0) return null;
    return Math.min(MAX_RADIUS_KM, Math.round(input * 10) / 10);
  }
  if (input.trim().startsWith('-') || input.includes('-')) return null;
  const cleaned = input.replace(/\s/g, '').replace(',', '.').replace(/[^\d.]/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(MAX_RADIUS_KM, Math.round(n * 10) / 10);
}
