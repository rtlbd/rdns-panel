import { useState } from "react";
import { useData, type Row, type ServerStatus, type Stats, type Upstream } from "./api";
import { Traffic } from "./chart";
import { count, day, ms, share, short } from "./format";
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
  const { data: stats, error, isStale } = useData<Stats>(`stats?hours=${hours}&top=8`, hours > 24 ? 60 : 10);
  const { data: upstreams } = useData<{ upstreams: Upstream[] }>("upstreams", 30);
  if (!stats) return <Problem error={error} />;
  const { total, top } = stats;
  const ofAll = (row: Row) => share(row.count, total.queries);
  const results: Row[] = [
    ["allowed", total.queries - total.blocked - total.rate_limited - total.errors] as const,
    ["blocked", total.blocked] as const,
    ["rate_limited", total.rate_limited] as const,
    ["error", total.errors] as const,
  ].map(([status, count]) => ({ value: STATUS[status], count, average_ms: null }));
  return (
    <>
      <Problem error={error} />
      <div className="chips first" role="group" aria-label="কত সময়ের হিসাব">
        {RANGES.map(([value, text]) => (
          <button key={value} aria-pressed={value === hours} onClick={() => setHours(value)}>{text}</button>
        ))}
      </div>
      <div className={isStale ? "dash stale" : "dash"}>
        <div className="card">
          <Traffic stats={stats} isUp={!error} />
          {stats.first && Date.parse(stats.first) - Date.parse(stats.from) > hours * 36_000 && (
            <p className="note">হিসাব শুরু {day(stats.first, true)} থেকে</p>
          )}
        </div>
        <div className="stack">
          <Attention server={server} stats={stats} upstreams={upstreams?.upstreams ?? []} />
          <div className="card">
            <h2>কোন পথে কত</h2>
            <Bars
              rows={top.listeners}
              all={total.queries}
              value={ofAll}
            />
          </div>
        </div>
        <div className="figs">
          <Figure value={short(total.queries)} name="মোট query" />
          <Figure value={share(total.blocked, total.queries)} name="block হয়েছে" />
          <Figure value={share(total.cached, total.queries)} name="cache থেকে" />
          <Figure value={ms(total.average_ms)} name="গড় সময়" />
        </div>
        <Most stats={stats} />
        <div className="card">
          <h2>Query-র কী হলো</h2>
          <Bars rows={results} all={total.queries} value={ofAll} />
        </div>
      </div>
    </>
  );
}

const Figure = ({ value, name }: { value: string; name: string }) => (
  <div className="card">
    <b>{value}</b>
    <small className="soft">{name}</small>
  </div>
);

/** What somebody should look at. */
function Attention({ server, stats: { total }, upstreams }: { server: ServerStatus | null; stats: Stats; upstreams: Upstream[] }) {
  const failing = upstreams.flatMap((upstream) => {
    const errors = Object.values(upstream.errors).reduce((a, b) => a + b, 0);
    return errors / Math.max(upstream.queries, 1) > 0.01 ? [{ id: upstream.id, errors }] : [];
  });
  const expiring = Object.entries(server?.certificates ?? {}).filter(([, days]) => days < 14);
  const isFine = failing.length === 0 && expiring.length === 0 && total.errors === 0 && total.rate_limited === 0;
  return (
    <ul className="list">
      {expiring.map(([file, days]) => (
        <li key={file}><Go href="#/servers" icon="cert" warn title={days < 0 ? "সার্টিফিকেটের মেয়াদ শেষ" : `সার্টিফিকেট ${days} দিন বাকি`} note={file} /></li>
      ))}
      {failing.map(({ id, errors }) => (
        <li key={id}>
          <Go href="#/servers" icon="server" warn title={`${id} থেকে উত্তর আসছে না`} note={`চালুর পর ${count(errors)} বার`} />
        </li>
      ))}
      {total.errors > 0 && (
        <li><Go href="#/queries?status=error" icon="alert" warn title={`${count(total.errors)}টা query ব্যর্থ`} note="কেন, তা query-তে চাপলে দেখা যাবে" /></li>
      )}
      {total.rate_limited > 0 && (
        <li><Go href="#/queries?status=rate_limited" icon="wall" warn title={`${count(total.rate_limited)}টা query সীমা পার`} note="কেউ অনেক বেশি query পাঠিয়েছে" /></li>
      )}
      {isFine && <li className="empty">সব ঠিক আছে</li>}
    </ul>
  );
}

const KINDS = [["names", "নাম"], ["blocked_names", "Block"], ["clients", "Client"], ["lists", "List"]] as const;

function Most({ stats: { top } }: { stats: Stats }) {
  const [kind, setKind] = useState<(typeof KINDS)[number][0]>("names");
  const rows = top[kind];
  const href = ({ value }: Row) => {
    const field = kind === "clients" ? "client" : "name";
    return `#/queries?${field}=${encodeURIComponent(value)}${kind === "blocked_names" ? "&status=blocked" : ""}`;
  };
  return (
    <div className="card">
      <h2>সবচেয়ে বেশি</h2>
      <Tabs label="কীসের তালিকা" value={kind} options={KINDS} onChange={setKind} />
      <Bars rows={rows} all={rows[0]?.count ?? 1} {...(kind !== "lists" && { href })} />
    </div>
  );
}
