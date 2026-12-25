import { useState } from "react";
import { useData, type Row, type ServerStatus, type Stats, type Upstream } from "./api";
import { Traffic } from "./chart";
import { count, day, ms, share, short } from "./format";
import type { IconName } from "./icons";
import { Bars, Go, Problem, STATUS, Tabs } from "./parts";

const RANGES = [
  [1, "1 ঘণ্টা"],
  [6, "6 ঘণ্টা"],
  [12, "12 ঘণ্টা"],
  [24, "24 ঘণ্টা"],
  [72, "3 দিন"],
  [168, "7 দিন"],
  [360, "15 দিন"],
  [720, "1 মাস"],
] as const;

export function Dashboard({ server }: { server: ServerStatus | null }) {
  const [hours, setHours] = useState(1);
  const { data: stats, error, isStale } = useData<Stats>(`stats?hours=${hours}&top=10`, hours > 24 ? 60 : 10);
  const { data: upstreams } = useData<{ upstreams: Upstream[] }>("upstreams", 30);
  if (!stats) return <Problem error={error} />;
  const { total } = stats;
  const problems = findProblems(server, stats, upstreams?.upstreams ?? []);
  return (
    <>
      <Problem error={error} />
      <div className="ranges" role="group" aria-label="কত সময়ের হিসাব">
        {RANGES.map(([value, text]) => (
          <button key={value} aria-pressed={value === hours} onClick={() => setHours(value)}>{text}</button>
        ))}
      </div>
      <div className={isStale ? "dash stale" : "dash"}>
        {problems.length > 0 && (
          <ul className="list whole">{problems.map((problem) => <li key={problem.title}><Go warn {...problem} /></li>)}</ul>
        )}
        <div className="card">
          <Traffic stats={stats} state={error ? "down" : problems.length ? "up" : "fine"} />
          {stats.first && Date.parse(stats.first) - Date.parse(stats.from) > hours * 36_000 && (
            <p className="note">হিসাব শুরু {day(stats.first, true)} থেকে</p>
          )}
        </div>
        <dl className="card figs">
          <Figure value={short(total.queries)} name="মোট query" />
          <Figure value={share(total.blocked, total.queries)} name="block হয়েছে" />
          <Figure value={share(total.cached, total.queries)} name="cache থেকে" />
          <Figure value={ms(total.average_ms)} name="গড় সময়" />
        </dl>
        <Shares stats={stats} />
        <Most stats={stats} />
      </div>
    </>
  );
}

const Figure = ({ value, name }: { value: string; name: string }) => (
  <div>
    <dt>{name}</dt>
    <dd>{value}</dd>
  </div>
);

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

const SHARES = [["status", "ফলাফল"], ["listeners", "পথ"]] as const;

/** What became of the queries, and how they came. */
function Shares({ stats: { total, top } }: { stats: Stats }) {
  const [kind, setKind] = useState<(typeof SHARES)[number][0]>("status");
  const results = ([
    ["allowed", total.queries - total.blocked - total.rate_limited - total.errors],
    ["blocked", total.blocked],
    ["rate_limited", total.rate_limited],
    ["error", total.errors],
  ] as const).filter(([, count]) => count > 0);
  const rows = kind === "listeners" ? top.listeners : results.map(([status, count]) => ({ value: STATUS[status], count, average_ms: null }));
  return (
    <div className="card">
      <h2>কোথায় কত</h2>
      <Tabs label="কীসের ভাগ" value={kind} options={SHARES} onChange={setKind} />
      <Bars rows={rows} all={total.queries} value={(row) => share(row.count, total.queries)} />
    </div>
  );
}

const KINDS = [["names", "নাম"], ["blocked_names", "Block"], ["clients", "Client"], ["lists", "List"]] as const;

function Most({ stats: { top } }: { stats: Stats }) {
  const [kind, setKind] = useState<(typeof KINDS)[number][0]>("names");
  const [isOpen, setOpen] = useState(false);
  const rows = top[kind];
  const href = ({ value }: Row) => {
    const field = kind === "clients" ? "client" : "name";
    return `#/queries?${field}=${encodeURIComponent(value)}${kind === "blocked_names" ? "&status=blocked" : ""}`;
  };
  return (
    <div className={isOpen ? "card whole most open" : "card whole most"}>
      <h2>সবচেয়ে বেশি</h2>
      <Tabs label="কীসের তালিকা" value={kind} options={KINDS} onChange={setKind} />
      <Bars rows={rows} all={rows[0]?.count ?? 1} href={kind === "lists" ? undefined : href} />
      {rows.length > 5 && <button className="btn" onClick={() => setOpen(!isOpen)}>{isOpen ? "কম দেখুন" : `আরও ${rows.length - 5}টা`}</button>}
    </div>
  );
}
