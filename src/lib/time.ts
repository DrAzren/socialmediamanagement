import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";
import { TIMEZONE } from "./platforms/meta";

/** Format a UTC date in Malaysia time. */
export function fmtMY(date: Date | string | number, pattern = "d MMM yyyy, h:mm a"): string {
  return format(new TZDate(new Date(date).getTime(), TIMEZONE), pattern);
}

/** Interpret "yyyy-MM-ddTHH:mm" wall-clock time in Malaysia and return the UTC Date. */
export function fromMYLocal(local: string): Date {
  const [d, t = "00:00"] = local.split("T");
  const [y, m, day] = d.split("-").map(Number);
  const [hh, mm] = t.split(":").map(Number);
  return new Date(new TZDate(y, m - 1, day, hh, mm, 0, TIMEZONE).getTime());
}

/** UTC Date → "yyyy-MM-ddTHH:mm" in Malaysia time (for datetime-local inputs). */
export function toMYLocal(date: Date | string): string {
  return fmtMY(date, "yyyy-MM-dd'T'HH:mm");
}

/** Malaysia-time calendar date key yyyy-MM-dd */
export function myDayKey(date: Date | string | number): string {
  return fmtMY(date, "yyyy-MM-dd");
}

export function nowMY(): TZDate {
  return new TZDate(Date.now(), TIMEZONE);
}

export function relativeTime(date: Date | string): string {
  const diff = new Date(date).getTime() - Date.now();
  const abs = Math.abs(diff);
  const units: [number, string][] = [[86400000, "day"], [3600000, "hour"], [60000, "minute"]];
  for (const [ms, name] of units) {
    if (abs >= ms) {
      const n = Math.round(abs / ms);
      return diff > 0 ? `in ${n} ${name}${n > 1 ? "s" : ""}` : `${n} ${name}${n > 1 ? "s" : ""} ago`;
    }
  }
  return diff > 0 ? "in a moment" : "just now";
}
