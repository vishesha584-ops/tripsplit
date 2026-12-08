// Display formatting for dates, times and names. Pure functions (en-IN locale), no React.

const MS_PER_DAY = 86_400_000;

export function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/** "2026-12-05" -> "5 Dec". Local dates (no time) are read as local midnight. */
export function formatDay(iso: string, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) {
  if (!iso) return "";
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  return isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-IN", opts);
}

/** "2026-12-05T14:00" -> "5 Dec, 2:00 pm". */
export function formatDateTime(local: string | null) {
  if (!local) return "";
  const d = new Date(local);
  return isNaN(d.getTime())
    ? local
    : d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

/** Trip day number (Day 1 is the start date) for a YYYY-MM-DD date. */
export function dayNumber(tripStart: string, iso: string) {
  const a = new Date(`${tripStart}T00:00:00Z`).getTime();
  const b = new Date(`${iso}T00:00:00Z`).getTime();
  return Math.round((b - a) / MS_PER_DAY) + 1;
}

/** "just now", "5m ago", "3h ago", "2d ago". */
export function timeAgo(ts: number, now = Date.now()) {
  const s = Math.max(1, Math.round((now - ts) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

/** "5 Dec, 2:23 pm" for a millisecond timestamp. */
export const formatTimestamp = (ms: number) =>
  new Date(ms).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** The later of two YYYY-MM-DD dates. */
export const maxDate = (a: string, b: string) => (a > b ? a : b);

/** A YYYY-MM-DD date moved inside [start, end]. */
export const clampDate = (date: string, start: string, end: string) => (date < start ? start : date > end ? end : date);

/** "14:30" -> "2:30 pm". Empty for no time. */
export function formatClock(t: string | null) {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}
