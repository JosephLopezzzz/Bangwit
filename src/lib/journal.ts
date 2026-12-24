import type { Language } from "../i18n/types";
import type { CatchEntry } from "../types/catch";
import type { FishingTrip } from "../types/fishing-trip";

export type TripGroup = { trip: FishingTrip; catches: CatchEntry[] };
export type JournalDay = { date: string; trips: TripGroup[]; catches: CatchEntry[] };
export type JournalMonth = { month: string; days: JournalDay[]; tripCount: number; catchCount: number };

const newestFirst = (a: string, b: string) => b.localeCompare(a);

/**
 * One timeline, newest first. A linked catch sits under its trip on the day the trip started,
 * even when it was caught after midnight. Records without a date come last.
 */
export function buildTimeline(trips: FishingTrip[], catches: CatchEntry[]): JournalMonth[] {
  const days = new Map<string, JournalDay>();
  const dayFor = (date: string) => {
    const day = days.get(date) ?? { date, trips: [], catches: [] };
    days.set(date, day);
    return day;
  };
  const groups = new Map<number, TripGroup>();
  for (const trip of [...trips].sort((a, b) => newestFirst(a.startTime, b.startTime))) {
    const group: TripGroup = { trip, catches: [] };
    if (trip.id !== undefined) groups.set(trip.id, group);
    dayFor(trip.date).trips.push(group);
  }
  for (const entry of catches) {
    const group = entry.tripId === undefined ? undefined : groups.get(entry.tripId);
    (group ?? dayFor(entry.date)).catches.push(entry);
  }

  const months = new Map<string, JournalMonth>();
  for (const day of [...days.values()].sort((a, b) => newestFirst(a.date, b.date))) {
    const key = day.date.slice(0, 7);
    const month = months.get(key) ?? { month: key, days: [], tripCount: 0, catchCount: 0 };
    month.days.push(day);
    month.tripCount += day.trips.length;
    month.catchCount += day.catches.length + day.trips.reduce((total, group) => total + group.catches.length, 0);
    months.set(key, month);
  }
  return [...months.values()];
}

/** Trips store one date, the start date. An earlier end time means the trip ran past midnight. */
export function endsNextDay(startTime: string, endTime: string) {
  return endTime !== "" && endTime < startTime;
}

export function localDate(offsetDays = 0): string {
  const now = new Date();
  now.setDate(now.getDate() + offsetDays);
  return toDateValue(now);
}

export function nextDate(date: string): string {
  const next = new Date(`${date}T12:00:00`);
  next.setDate(next.getDate() + 1);
  return toDateValue(next);
}

function toDateValue(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** Formats a stored YYYY-MM-DD date, or returns "" when it is missing or unreadable. */
export function formatDay(date: string, lang: Language, options: Intl.DateTimeFormatOptions) {
  const parsed = new Date(`${date}T12:00:00`);
  if (!date || Number.isNaN(parsed.getTime())) return "";
  return new Intl.DateTimeFormat(lang === "fil" ? "fil-PH" : "en-US", options).format(parsed);
}

function clock(time: string) {
  const [hour, minute] = time.split(":").map(Number);
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return null;
  return { text: `${hour % 12 || 12}:${String(minute).padStart(2, "0")}`, period: hour < 12 ? "AM" : "PM" };
}

/** "6:00 – 9:30 AM", or "5:30 PM – 2:10 AM" when the two halves of the day differ. */
export function formatTimeRange(startTime: string, endTime: string) {
  const start = clock(startTime);
  const end = clock(endTime);
  if (!start) return end ? `${end.text} ${end.period}` : "";
  if (!end) return `${start.text} ${start.period}`;
  return `${start.text}${start.period === end.period ? "" : ` ${start.period}`} – ${end.text} ${end.period}`;
}

export function catchSize(entry: CatchEntry) {
  return [
    entry.length && `${entry.length} ${entry.lengthUnit ?? "cm"}`,
    entry.weight && `${entry.weight} ${entry.weightUnit ?? "g"}`,
  ]
    .filter(Boolean)
    .join(" · ");
}
