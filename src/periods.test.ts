import { expect, test } from "vitest";
import type { Point, Query, Stats } from "./api";
import { compare, statistics } from "./periods";

const HOUR = 3600_000;
const start = Date.parse("2026-01-01T00:00:00Z");
const time = (hours: number) => new Date(start + hours * HOUR).toISOString();

function hourly(from: number, to: number, queries: (hour: number) => number, first = from): Stats {
  const series = Array.from({ length: Math.ceil(to - from) }, (_, index): Point => {
    const all = queries(from + index);
    return { time: time(from + index), queries: all, blocked: all / 10, rate_limited: 0, errors: 0, cached: 0, average_ms: 5 };
  });
  const total = { ...series[0]!, queries: series.reduce((sum, point) => sum + point.queries, 0) };
  return { from: time(from), to: time(to), first: time(first), step_seconds: 3600, total, series, top: {} as Stats["top"] };
}

test("a time is compared with the one before it", () => {
  const queries = (hour: number) => (hour < 24 ? 100 : 150);
  const now = hourly(24, 48, queries);
  const before = compare(now, hourly(0, 48, queries))!;
  expect(before).toMatchObject({ queries: 2400, blocked: 240, average_ms: 5 });
  expect(before.growth).toBeCloseTo(0.5);
  // The periods of the server are a bit longer than asked for.
  expect(compare(hourly(23, 48, () => 100), hourly(0, 48, () => 100))!.growth).toBeCloseTo(0);
  expect(compare(now, hourly(-6, 48, (hour) => (hour < 0 ? 9000 : queries(hour))))!.queries).toBe(2400);
  // There must be something to compare with.
  expect(compare(now, hourly(0, 48, queries, 10))).toBeNull();
  expect(compare(now, hourly(0, 48, (hour) => (hour < 24 ? 0 : 1)))).toBeNull();
});

test("queries become statistics", () => {
  const query = (hours: number, name: string, status: Query["status"]): Query => ({
    id: 1, time: time(hours), client: "192.0.2.1", tenant: "a", listener: "doh", name, type: "A", rcode: "NOERROR",
    status, elapsed_ms: 4, answers: [], cached: status === "allowed", rule: null, upstream: null,
  });
  const queries = [query(5.99, "a.example", "allowed"), query(3, "ads.example", "blocked"), query(1, "a.example", "allowed")];
  const stats = statistics(queries, start / 1000 + 6 * 3600);
  expect(stats.total).toEqual({ queries: 3, blocked: 1, rate_limited: 0, errors: 0, cached: 2, average_ms: 4 });
  expect(stats.step_seconds).toBe(600);
  expect(stats.series.length).toBe(31);
  expect(stats.top.names.map((row) => [row.value, row.count])).toEqual([["a.example", 2], ["ads.example", 1]]);
  expect(stats.top.blocked_names.length).toBe(1);
});
