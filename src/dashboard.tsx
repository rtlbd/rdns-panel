import { useState } from "react";
import { useData, type ServerStatus, type Stats, type Upstream } from "./api";
import { count, day, ms, plural, share, short } from "./format";
import type { IconName } from "./icons";
import { t } from "./lang";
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
    ...others.map((other): Shown => ({ onClick: () => look(other), icon: "server", title: `${other.name}: ${other.text}`, note: t("চাপলে ওই সার্ভারে যাবেন", "Goes to that server") })),
    ...(stats ? findProblems(server, stats, upstreams?.upstreams ?? []) : []),
  ];
  const was = (value: string) => before ? t(`ছিল ${value}`, `Was ${value}`) : "";
  const figures: [Metric, string, string, string][] = total ? [
    ["queries", t("Query", "Queries"), short(total.queries), before ? grown(before.growth) : ""],
    ["blocked", t("Block", "Blocked"), share(total.blocked, total.queries), was(share(before?.blocked ?? 0, before?.queries ?? 0))],
    ["cached", "Cache", share(total.cached, total.queries), was(share(before?.cached ?? 0, before?.queries ?? 0))],
    ["average_ms", t("গড় সময়", "Average time"), ms(total.average_ms), was(ms(before?.average_ms ?? null))],
  ] : [];
  return (
    <>
      <div className="top dashtop">
        <h1>{t("ড্যাশবোর্ড", "Dashboard")}</h1>
        <Ranges hours={hours} onChange={setHours} />
      </div>
      <Problem error={error} />
      {problems.length > 0 && <ul className="warns">{problems.map((problem) => <li key={problem.title}><Go {...problem} /></li>)}</ul>}
      {stats && (
        <div className={isStale ? "stale" : ""}>
          <section className="panel">
            <Figures value={metric} options={figures} onChange={setMetric} />
            <Traffic stats={stats} metric={metric} />
            {before && <p className="note">{t(<>তুলনা আগের {hours > 24 ? `${hours / 24} দিনের` : `${hours} ঘণ্টার`} সাথে</>, <>Compared with the {hours > 24 ? `${hours / 24} days` : hours === 1 ? "hour" : `${hours} hours`} before</>)}</p>}
            {stats.first && Date.parse(stats.first) - Date.parse(stats.from) > hours * 36_000 && (
              <p className="note">{t(<>হিসাব শুরু {day(stats.first, true)} থেকে</>, <>Since {day(stats.first, true)}</>)}</p>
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
  if (percent === 0) return t("আগের মতোই", "Same as before");
  return `${count(percent)}% ${growth > 0 ? t("বেশি", "more") : t("কম", "less")}`;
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
    const title = days < 0 ? t("সার্টিফিকেটের মেয়াদ শেষ", "The certificate has expired") : t(`সার্টিফিকেট ${days} দিন বাকি`, `The certificate expires in ${plural(days, "day", "days")}`);
    problems.push({ href: "#/servers", icon: "cert", title, note: file });
  }
  for (const { id, errors, queries } of upstreams) {
    const failed = Object.values(errors).reduce((a, b) => a + b, 0);
    if (failed / Math.max(queries, 1) <= 0.01) continue;
    problems.push({ href: "#/servers", icon: "server", title: t(`${id} থেকে উত্তর আসছে না`, `No answers from ${id}`), note: t(`চালুর পর ${count(failed)} বার`, `${plural(failed, "time", "times")} since the start`) });
  }
  if (total.errors > 0) {
    problems.push({ href: "#/queries?status=error", icon: "alert", title: t(`${count(total.errors)}টা query ব্যর্থ`, `${plural(total.errors, "query", "queries")} failed`), note: t("কেন, তা query-তে চাপলে দেখা যাবে", "Open a query to see why") });
  }
  if (total.rate_limited > 0) {
    problems.push({ href: "#/queries?status=rate_limited", icon: "wall", title: t(`${count(total.rate_limited)}টা query সীমা পার`, `${plural(total.rate_limited, "query", "queries")} over the limit`), note: t("কেউ অনেক বেশি query পাঠিয়েছে", "Somebody sends far too many queries") });
  }
  return problems;
}

const TOPS: Tables[] = [
  [["names", t("নাম", "Names"), "queries", "queries?name"], ["blocked_names", t("Block হওয়া নাম", "Blocked names"), "blocked", "queries?status=blocked&name"]],
  [["clients", t("Client", "Clients"), "queries", "client?ip"], ["tenants", t("Tenant", "Tenants"), "queries", "queries?tenant"]],
  [["status", t("ফল", "Results"), "queries", "queries?status"], ["types", t("ধরন", "Types"), "queries", "queries?type"], ["lists", "List", "blocked"]],
  [["listeners", t("Listener", "Listeners"), "queries"], ["upstreams", t("Upstream", "Upstreams"), "queries"]],
];
