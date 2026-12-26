// The queries over time, or one figure of them.

import type { Point, Stats } from "./api";
import { number, Plot } from "./chart";
import { ms, share } from "./format";
import { t } from "./lang";
import { join } from "./periods";

export type Metric = "queries" | "blocked" | "cached" | "average_ms";

export function Traffic({ stats, metric }: { stats: Stats; metric: Metric }) {
  if (metric === "average_ms") {
    return <Plot data={stats} join={join} value={(point) => point.average_ms ?? 0} tick={number} tell={(point) => ms(point.average_ms)} about={t("উত্তর দিতে গড়ে কত ms", "Average ms until the answer")} />;
  }
  if (metric !== "queries") {
    const part = (point: Point) => (100 * point[metric]) / Math.max(point.queries, 1);
    return <Plot data={stats} join={join} value={part} isOrange={metric === "blocked"} tick={(tick) => `${number(tick)}%`} tell={(point) => share(point[metric], point.queries)} about={t("মোট query-র কত ভাগ", "Part of all queries")} />;
  }
  // Small servers would only have zeros per second.
  const most = Math.max(0, ...stats.series.map((point) => point.queries / stats.step_seconds));
  const [factor, unit] = most >= 3 ? [1, t("সেকেন্ডে", "per second")] : 60 * most >= 3 ? [60, t("মিনিটে", "per minute")] : [3600, t("ঘণ্টায়", "per hour")];
  return (
    <Plot
      data={stats}
      join={join}
      value={(point) => (factor * point.queries) / point.seconds}
      part={(point) => (factor * point.blocked) / point.seconds}
      names={[t("চলেছে", "Allowed"), t("Block", "Blocked")]}
      tick={number}
      tell={(point) => {
        const value = number((factor * point.queries) / point.seconds);
        return t(`${unit} ${value}`, `${value} ${unit}`);
      }}
      more={(point) => t(`block ${share(point.blocked, point.queries)}`, `${share(point.blocked, point.queries)} blocked`)}
    />
  );
}
