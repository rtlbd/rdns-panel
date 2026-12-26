// Numbers of a time, from those of its parts.

import type { Point, Query, Row, Stats } from "./api";

export function join(points: Point[]) {
  const sum = (field: "queries" | "blocked" | "rate_limited" | "errors" | "cached") => points.reduce((all, point) => all + point[field], 0);
  const timed = points.filter((point) => point.average_ms !== null);
  const weight = timed.reduce((all, point) => all + point.queries, 0);
  return {
    queries: sum("queries"),
    blocked: sum("blocked"),
    rate_limited: sum("rate_limited"),
    errors: sum("errors"),
    cached: sum("cached"),
    average_ms: weight ? timed.reduce((all, point) => all + point.average_ms! * point.queries, 0) / weight : null,
  };
}

const at = (time: string) => Date.parse(time) / 1000;

/**
 * What was before `now`, from statistics that go back twice as far. `growth` is
 * of the queries per second, because the periods aren't equally long.
 */
export function compare(now: Stats, twice: Stats) {
  const { step_seconds: step, first, from } = twice;
  if (!first || at(first) > at(from) + step) return null;
  const length = Math.max(at(now.to) - at(now.from), 1);
  // The server starts a bit earlier than asked for, which could be a busier hour.
  const start = at(now.from) - length - step / 2;
  const points = twice.series.filter((point) => at(point.time) >= start && at(point.time) + step <= at(now.from));
  const before = join(points);
  if (before.queries === 0) return null;
  const rate = now.total.queries / length;
  return { ...before, growth: rate / (before.queries / (points.length * step)) - 1 };
}

const STEPS = [60, 600, 3600, 10_800, 21_600];

/** Statistics of these queries, the latest first, that end at `to`. */
export function statistics(queries: Query[], to: number): Stats {
  const oldest = queries.length ? at(queries.at(-1)!.time) : to;
  const step = STEPS.find((step) => (to - oldest) / step <= 100) ?? STEPS.at(-1)!;
  const from = Math.floor(oldest / step) * step;
  const time = (seconds: number) => new Date(seconds * 1000).toISOString();
  const groups: Query[][] = Array.from({ length: Math.floor((to - from) / step) + 1 }, () => []);
  for (const query of queries) groups[Math.min(Math.floor((at(query.time) - from) / step), groups.length - 1)]!.push(query);
  const series = groups.map((group, index): Point => {
    const of = (status: Query["status"]) => group.filter((query) => query.status === status).length;
    return {
      time: time(from + index * step),
      queries: group.length,
      blocked: of("blocked"),
      rate_limited: of("rate_limited"),
      errors: of("error"),
      cached: group.filter((query) => query.cached).length,
      average_ms: group.length ? group.reduce((sum, query) => sum + query.elapsed_ms, 0) / group.length : null,
    };
  });
  const top = (value: (query: Query) => string | null | undefined): Row[] => {
    const counts = new Map<string, number>();
    for (const query of queries) {
      const one = value(query);
      if (one) counts.set(one, (counts.get(one) ?? 0) + 1);
    }
    return [...counts].map(([value, count]) => ({ value, count, average_ms: null })).sort((a, b) => b.count - a.count).slice(0, 20);
  };
  return {
    from: time(from),
    to: time(to),
    first: time(oldest),
    step_seconds: step,
    total: join(series),
    series,
    top: {
      names: top((query) => query.name),
      blocked_names: top((query) => (query.status === "blocked" ? query.name : null)),
      clients: top((query) => query.client),
      tenants: top((query) => query.tenant),
      types: top((query) => query.type),
      rcodes: top((query) => query.rcode),
      lists: top((query) => (query.status === "blocked" ? query.rule?.list : null)),
      upstreams: top((query) => query.upstream?.id),
      listeners: top((query) => query.listener),
    },
  };
}
