import assert from "node:assert/strict";
import { test } from "node:test";
import { buildTimeline, endsNextDay } from "../src/lib/journal.ts";

const trip = (id, date, startTime) => ({ id, date, startTime, endTime: "", location: `Trip ${id}`, savedAt: date });
const caught = (id, date, tripId) => ({ id, date, tripId, species: `Fish ${id}`, savedAt: `${date}T0${id}:00:00Z` });

test("groups trips and catches by month and day, newest first", () => {
  const months = buildTimeline(
    [trip(1, "2026-12-20", "17:30"), trip(2, "2026-12-13", "06:00")],
    [caught(1, "2026-12-20", 1), caught(2, "2026-11-06"), caught(3, "2026-12-13")],
  );
  assert.equal(months.length, 2);
  assert.deepEqual([months[0].tripCount, months[0].catchCount], [2, 2]);
  assert.deepEqual([months[1].tripCount, months[1].catchCount], [0, 1]);
  assert.deepEqual(
    months[0].days.map((day) => day.date),
    ["2026-12-20", "2026-12-13"],
  );
});

test("keeps every catch even when its trip is missing", () => {
  const text = JSON.stringify(buildTimeline([], [caught(1, "2026-12-20", 99), caught(2, "", undefined)]));
  assert.match(text, /Fish 1/);
  assert.match(text, /Fish 2/);
});

test("an earlier end time means the trip ended the next day", () => {
  assert.equal(endsNextDay("17:30", "02:10"), true);
  assert.equal(endsNextDay("06:00", "09:30"), false);
  assert.equal(endsNextDay("17:30", ""), false);
});
