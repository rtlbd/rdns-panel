import { useState } from "react";
import { useData, type Row, type ServerStatus, type Stats, type Upstream } from "./api";
import { Traffic } from "./chart";
import { count, ms, share, short } from "./format";
import { Bars, Go, Problem, STATUS, Tabs } from "./parts";

const RANGES = [["1", "1 ঘণ্টা"], ["6", "6 ঘণ্টা"], ["24", "24 ঘণ্টা"]] as const;
type Range = (typeof RANGES)[number][0];

export function Dashboard({ server }: { server: ServerStatus | null }) {
  const [hours, setHours] = useState<Range>("1");
  const { data: stats, error, isStale } = useData<Stats>(`stats?hours=${hours}&top=8`, 10);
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
      <Tabs label="কত সময়ের হিসাব" value={hours} options={RANGES} onChange={setHours} />
      <div className={isStale ? "dash stale" : "dash"}>
        <div className="card">
          <Traffic stats={stats} isUp={!error} />
        </div>
        <div className="stack">
          <Attention stats={stats} upstreams={upstreams?.upstreams ?? []} />
          <div className="card">
            <h2>কোন পথে কত</h2>
            <Bars
              rows={top.listeners ?? []}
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
      {server && <p className="note">সব হিসাব মেমরিতে থাকে, তাই সার্ভার restart হলে নতুন করে শুরু হয়।</p>}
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
function Attention({ stats: { total }, upstreams }: { stats: Stats; upstreams: Upstream[] }) {
  const failing = upstreams.flatMap((upstream) => {
    const errors = Object.values(upstream.errors).reduce((a, b) => a + b, 0);
    return errors / Math.max(upstream.queries, 1) > 0.01 ? [{ id: upstream.id, errors }] : [];
  });
  const isFine = failing.length === 0 && total.errors === 0 && total.rate_limited === 0;
  return (
    <ul className="list">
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
