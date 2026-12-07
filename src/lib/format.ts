const LAGOS_TIMEZONE = 'Africa/Lagos';

/**
 * Normalize phone numbers so Nigerian local numbers (080...) and E.164 (+234...)
 * map consistently to a single canonical string.
 */
export function normalizePhone(raw: string): string {
  const cleaned = raw.trim().replace(/[\s\-()]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('0') && cleaned.length === 11) {
    return `+234${cleaned.slice(1)}`;
  }
  if (!cleaned.startsWith('+') && /^\d{10,15}$/.test(cleaned)) {
    return `+${cleaned}`;
  }
  return cleaned;
}

/**
 * Deterministic email identifier for Supabase Email/Password auth
 * so farmers only ever enter Phone + Password in the UI.
 */
export function phoneToSyntheticEmail(rawPhone: string): string {
  const normalized = normalizePhone(rawPhone);
  const digits = normalized.replace(/\D/g, '');
  return `phone_${digits}@agrohub.local`;
}

export function isValidPhone(rawPhone: string): boolean {
  const digits = normalizePhone(rawPhone).replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

/**
 * Format integer kobo into Nigerian Naira string (e.g. ₦12,500 or ₦12,500.50).
 */
export function formatNairaFromKobo(kobo: number): string {
  const safeKobo = Number.isFinite(kobo) ? Math.trunc(kobo) : 0;
  const naira = safeKobo / 100;
  const hasKobo = safeKobo % 100 !== 0;
  const formatted = new Intl.NumberFormat('en-NG', {
    minimumFractionDigits: hasKobo ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(Math.abs(naira));
  return `${safeKobo < 0 ? '-' : ''}₦${formatted}`;
}

/**
 * Parse a user-entered Naira string/number into whole kobo (> 0), or null if invalid.
 */
export function nairaToKobo(input: string | number): number | null {
  const num = typeof input === 'number' ? input : Number(String(input).replace(/,/g, '').trim());
  if (!Number.isFinite(num) || num <= 0) return null;
  const kobo = Math.round(num * 100);
  return kobo > 0 ? kobo : null;
}

export function koboToNairaString(kobo: number): string {
  return (kobo / 100).toFixed(kobo % 100 === 0 ? 0 : 2);
}

/**
 * Format a YYYY-MM-DD date or ISO timestamp in Africa/Lagos time.
 */
export function formatLagosDate(value: string | null | undefined): string {
  if (!value) return '—';
  // If date-only YYYY-MM-DD, interpret safely at noon UTC so date never shifts across timezones
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T12:00:00Z`)
    : new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-NG', {
    timeZone: LAGOS_TIMEZONE,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatLagosDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-NG', {
    timeZone: LAGOS_TIMEZONE,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

/**
 * Today's YYYY-MM-DD string in Africa/Lagos timezone.
 */
export function todayLagosDate(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: LAGOS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  return `${y}-${m}-${d}`;
}

export function validatePositiveNumber(value: string | number): number | null {
  const num = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isFinite(num) || num <= 0) return null;
  return num;
}

export function isDateOnOrAfter(candidate: string | null | undefined, baseline: string): boolean {
  if (!candidate) return true;
  return candidate >= baseline;
}

export function formatKg(kg: number | null | undefined): string {
  if (kg === null || kg === undefined || !Number.isFinite(Number(kg))) return '0 kg';
  return `${new Intl.NumberFormat('en-NG', { maximumFractionDigits: 2 }).format(Number(kg))} kg`;
}

export function formatHectares(ha: number | null | undefined): string {
  if (ha === null || ha === undefined || !Number.isFinite(Number(ha))) return '—';
  return `${new Intl.NumberFormat('en-NG', { maximumFractionDigits: 2 }).format(Number(ha))} ha`;
}

/** Add (or subtract) whole days to a YYYY-MM-DD date. Works in UTC so it never shifts a day. */
export function addDaysToDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Whole days from `from` to `to` (both YYYY-MM-DD). Negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

export function formatQuantity(value: number): string {
  return new Intl.NumberFormat('en-NG', { maximumFractionDigits: 2 }).format(value);
}
