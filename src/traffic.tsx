// The queries over time, or one figure of them.

import type { Point, Stats } from "./api";
import { number, Plot } from "./chart";
import { ms, share } from "./format";

export type Metric = "queries" | "blocked" | "cached" | "average_ms";

function join(points: Point[]) {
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

export function Traffic({ stats, metric }: { stats: Stats; metric: Metric }) {
  if (metric === "average_ms") {
    return <Plot data={stats} join={join} value={(point) => point.average_ms ?? 0} tick={number} tell={(point) => ms(point.average_ms)} about="উত্তর দিতে গড়ে কত ms" />;
  }
  if (metric !== "queries") {
    const part = (point: Point) => (100 * point[metric]) / Math.max(point.queries, 1);
    return <Plot data={stats} join={join} value={part} isOrange={metric === "blocked"} tick={(tick) => `${number(tick)}%`} tell={(point) => share(point[metric], point.queries)} about="মোট query-র কত ভাগ" />;
  }
  // Small servers would only have zeros per second.
  const isBusy = Math.max(0, ...stats.series.map((point) => point.queries / stats.step_seconds)) >= 3;
  const [factor, unit] = isBusy ? [1, "সেকেন্ডে"] : [60, "মিনিটে"];
  return (
    <Plot
      data={stats}
      join={join}
      value={(point) => (factor * point.queries) / point.seconds}
      part={(point) => (factor * point.blocked) / point.seconds}
      names={["চলেছে", "Block"]}
      tick={number}
      tell={(point) => `${unit} ${number((factor * point.queries) / point.seconds)}`}
      more={(point) => `block ${share(point.blocked, point.queries)}`}
    />
  );
}
