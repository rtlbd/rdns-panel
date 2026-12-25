import { useState } from "react";
import { useData, type Row, type ServerStatus, type Stats, type Upstream } from "./api";
import { Chart, type Metric } from "./chart";
import { count, day, ms, share, short } from "./format";
import type { IconName } from "./icons";
import { Go, Problem, STATUS } from "./parts";

/** With how many hours one of them has. */
const RANGES = [
  ["ঘণ্টা", 1, [1, 6, 12, 24]],
  ["দিন", 24, [3, 7, 15, 30]],
] as const;

/** Stays when somebody looks at another page and comes back. */
let lastHours = 1;

export function Dashboard({ server }: { server: ServerStatus | null }) {
  const [hours, setHours] = useState(lastHours);
  const [metric, setMetric] = useState<Metric>("queries");
  const { data: stats, error, isStale } = useData<Stats>(`stats?hours=${hours}&top=10`, hours > 24 ? 60 : 10);
  const { data: upstreams } = useData<{ upstreams: Upstream[] }>("upstreams", 30);
  const choose = (hours: number) => {
    lastHours = hours;
    setHours(hours);
  };
  const total = stats?.total;
  const problems = stats ? findProblems(server, stats, upstreams?.upstreams ?? []) : [];
  const figures: [Metric, string, string][] = total ? [
    ["queries", "Query", short(total.queries)],
    ["blocked", "Block", share(total.blocked, total.queries)],
    ["cached", "Cache", share(total.cached, total.queries)],
    ["average_ms", "গড় সময়", ms(total.average_ms)],
  ] : [];
  return (
    <>
      <div className="top dashtop">
        <h1>ড্যাশবোর্ড</h1>
        <div className="ranges">
          {RANGES.map(([unit, size, numbers]) => (
            <div key={unit} role="group" aria-label={`শেষ কত ${unit}`}>
              <span>{unit}</span>
              {numbers.map((number) => (
                <button key={number} aria-label={`শেষ ${number} ${unit}`} aria-pressed={number * size === hours} onClick={() => choose(number * size)}>{number}</button>
              ))}
            </div>
          ))}
        </div>
      </div>
      <Problem error={error} />
      {stats && (
        <div className={isStale ? "stale" : ""}>
          {problems.length > 0 && <ul className="warns">{problems.map((problem) => <li key={problem.title}><Go {...problem} /></li>)}</ul>}
          <section className="panel">
            <div className="figs" role="group" aria-label="গ্রাফে কী দেখাবে">
              {figures.map(([one, name, value]) => (
                <button key={one} aria-pressed={one === metric} onClick={() => setMetric(one)}><span>{name}</span><b>{value}</b></button>
              ))}
            </div>
            <Chart stats={stats} metric={metric} />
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

/** What somebody should look at. */
function findProblems(server: ServerStatus | null, { total }: Stats, upstreams: Upstream[]) {
  const problems: { href: string; icon: IconName; title: string; note: string }[] = [];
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

type Table = keyof Stats["top"] | "status";
/** What each value is a part of, and the filter for its queries. */
const TOPS: [Table, string, ("queries" | "blocked")?, string?][][] = [
  [["names", "নাম", "queries", "name"], ["blocked_names", "Block হওয়া নাম", "blocked", "status=blocked&name"]],
  [["clients", "Client", "queries", "client"], ["tenants", "Tenant", "queries", "tenant"]],
  [["status", "ফল", "queries", "status"], ["types", "ধরন", "queries", "type"], ["lists", "List", "blocked"]],
  [["listeners", "Listener", "queries"], ["upstreams", "Upstream", "queries"]],
];
const SHOWN = 6;

function rowsOf(table: Table, { total, top }: Stats): Row[] {
  if (table !== "status") return top[table];
  const { queries, blocked, rate_limited, errors } = total;
  const results = { allowed: queries - blocked - rate_limited - errors, blocked, rate_limited, error: errors };
  return Object.entries(results).filter(([, count]) => count > 0).map(([value, count]) => ({ value, count, average_ms: null }));
}

/** Where most of the queries are, by one thing at a time. */
function Top({ stats, tables }: { stats: Stats; tables: (typeof TOPS)[number] }) {
  const [chosen, setChosen] = useState(0);
  const [isOpen, setOpen] = useState(false);
  const [table, , whole = "queries", filter] = tables[chosen]!;
  const rows = rowsOf(table, stats);
  const most = Math.max(1, ...rows.map((row) => row.count));
  return (
    <section className="panel">
      <div className="pick" role="group" aria-label="কীসের তালিকা">
        {tables.map(([one, name], index) => <button key={one} aria-pressed={index === chosen} onClick={() => setChosen(index)}>{name}</button>)}
      </div>
      {rows.length === 0 && <p className="empty">এই সময়ে কিছু নেই</p>}
      <ul className="bars">
        {rows.slice(0, isOpen ? undefined : SHOWN).map((row) => {
          const name = table === "status" ? STATUS[row.value as keyof typeof STATUS] : row.value;
          const content = (
            <>
              <i style={{ width: `${(100 * row.count) / most}%` }} />
              <span title={name}>{name}</span>
              {table === "upstreams" && <small>{ms(row.average_ms)}</small>}
              <b>{short(row.count)}</b>
              <small>{share(row.count, stats.total[whole])}</small>
            </>
          );
          return <li key={row.value}>{filter ? <a href={`#/queries?${filter}=${encodeURIComponent(row.value)}`}>{content}</a> : <div>{content}</div>}</li>;
        })}
      </ul>
      {rows.length > SHOWN && <button className="link" onClick={() => setOpen(!isOpen)}>{isOpen ? "কম দেখুন" : `আরও ${count(rows.length - SHOWN)}টা`}</button>}
    </section>
  );
}
