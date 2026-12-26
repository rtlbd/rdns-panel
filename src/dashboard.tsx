import { useState } from "react";
import { useData, type ServerStatus, type Stats, type Upstream } from "./api";
import { count, day, ms, share, short } from "./format";
import type { IconName } from "./icons";
import { Figures, Go, Problem } from "./parts";
import { compare } from "./periods";
import { switchTo } from "./server";
import { Ranges, useHours } from "./ranges";
import { Top, type Tables } from "./top";
import { Traffic, type Metric } from "./traffic";

/** A server that isn't shown, and what is wrong with it */
interface Other {
  url: string;
  name: string;
  text: string;
  alerts: number;
}

export function Dashboard({ server, others }: { server: ServerStatus | null; others: Other[] }) {
  const [hours, setHours] = useHours();
  const [metric, setMetric] = useState<Metric>("queries");
  const { data: stats, error, isStale } = useData<Stats>(`stats?hours=${hours}&top=10`, hours > 24 ? 60 : 10);
  const { data: upstreams } = useData<{ upstreams: Upstream[] }>("upstreams", 30);
  // The server keeps 30 days.
  const twice = useData<Stats>(hours <= 360 ? `stats?hours=${2 * hours}&top=1` : null, 60);
  const before = stats && twice.data && !isStale && !twice.isStale ? compare(stats, twice.data) : null;
  const total = stats?.total;
  const look = ({ url, alerts }: Other) => {
    window.location.hash = alerts > 0 ? "#/alerts" : "#/";
    switchTo(url);
  };
  const problems = [
    ...others.map((other): Shown => ({ onClick: () => look(other), icon: "server", title: `${other.name}: ${other.text}`, note: "চাপলে ওই সার্ভারে যাবেন" })),
    ...(stats ? findProblems(server, stats, upstreams?.upstreams ?? []) : []),
  ];
  const was = (value: string) => before ? `ছিল ${value}` : "";
  const figures: [Metric, string, string, string][] = total ? [
    ["queries", "Query", short(total.queries), before ? grown(before.growth) : ""],
    ["blocked", "Block", share(total.blocked, total.queries), was(share(before?.blocked ?? 0, before?.queries ?? 0))],
    ["cached", "Cache", share(total.cached, total.queries), was(share(before?.cached ?? 0, before?.queries ?? 0))],
    ["average_ms", "গড় সময়", ms(total.average_ms), was(ms(before?.average_ms ?? null))],
  ] : [];
  return (
    <>
      <div className="top dashtop">
        <h1>ড্যাশবোর্ড</h1>
        <Ranges hours={hours} onChange={setHours} />
      </div>
      <Problem error={error} />
      {problems.length > 0 && <ul className="warns">{problems.map((problem) => <li key={problem.title}><Go {...problem} /></li>)}</ul>}
      {stats && (
        <div className={isStale ? "stale" : ""}>
          <section className="panel">
            <Figures value={metric} options={figures} onChange={setMetric} />
            <Traffic stats={stats} metric={metric} />
            {before && <p className="note">তুলনা আগের {hours > 24 ? `${hours / 24} দিনের` : `${hours} ঘণ্টার`} সাথে</p>}
            {stats.first && Date.parse(stats.first) - Date.parse(stats.from) > hours * 36_000 && (
              <p className="note">হিসাব শুরু {day(stats.first, true)} থেকে</p>
            )}
          </section>
          <div className="tops">
            {TOPS.map((tables) => <Top key={tables[0]![0]} stats={stats} tables={tables} />)}
          </div>
        </div>
      )}
    </>
  );
}

function grown(growth: number): string {
  const percent = Math.round(100 * Math.abs(growth));
  if (percent === 0) return "আগের মতোই";
  return `${count(percent)}% ${growth > 0 ? "বেশি" : "কম"}`;
}

interface Shown {
  href?: string;
  onClick?: () => void;
  icon: IconName;
  title: string;
  note: string;
}

/** What somebody should look at. */
function findProblems(server: ServerStatus | null, { total }: Stats, upstreams: Upstream[]) {
  const problems: Shown[] = [];
  for (const [file, days] of Object.entries(server?.certificates ?? {})) {
    if (days >= 14) continue;
    const title = days < 0 ? "সার্টিফিকেটের মেয়াদ শেষ" : `সার্টিফিকেট ${days} দিন বাকি`;
    problems.push({ href: "#/servers", icon: "cert", title, note: file });
  }
  for (const { id, errors, queries } of upstreams) {
    const failed = Object.values(errors).reduce((a, b) => a + b, 0);
    if (failed / Math.max(queries, 1) <= 0.01) continue;
    problems.push({ href: "#/servers", icon: "server", title: `${id} থেকে উত্তর আসছে না`, note: `চালুর পর ${count(failed)} বার` });
  }
  if (total.errors > 0) {
    problems.push({ href: "#/queries?status=error", icon: "alert", title: `${count(total.errors)}টা query ব্যর্থ`, note: "কেন, তা query-তে চাপলে দেখা যাবে" });
  }
  if (total.rate_limited > 0) {
    problems.push({ href: "#/queries?status=rate_limited", icon: "wall", title: `${count(total.rate_limited)}টা query সীমা পার`, note: "কেউ অনেক বেশি query পাঠিয়েছে" });
  }
  return problems;
}

const TOPS: Tables[] = [
  [["names", "নাম", "queries", "queries?name"], ["blocked_names", "Block হওয়া নাম", "blocked", "queries?status=blocked&name"]],
  [["clients", "Client", "queries", "client?ip"], ["tenants", "Tenant", "queries", "queries?tenant"]],
  [["status", "ফল", "queries", "queries?status"], ["types", "ধরন", "queries", "queries?type"], ["lists", "List", "blocked"]],
  [["listeners", "Listener", "queries"], ["upstreams", "Upstream", "queries"]],
];
