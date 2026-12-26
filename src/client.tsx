// One address that sends queries: what it asked for, and whether it may.

import { useMemo, useState } from "react";
import { useData, useEach, type Ban, type Query, type Stats } from "./api";
import { BanSheet, left, shared, unban } from "./bans";
import { only } from "./both";
import { count, day, ms, share, short } from "./format";
import { Icon } from "./icons";
import { Figures, Problem, Text, useWork } from "./parts";
import { statistics } from "./periods";
import { QueryTable } from "./queries";
import { Top, type Tables } from "./top";
import { Traffic, type Metric } from "./traffic";

/** The server only counts them for all clients together. */
const MOST = 1000;

export function Client({ ip }: { ip: string }) {
  const of = `client=${encodeURIComponent(ip)}`;
  const [metric, setMetric] = useState<Metric>("queries");
  const [isBanning, setBanning] = useState(false);
  const { data, error } = useData<{ queries: Query[]; next: number | null }>(`queries?limit=${MOST}&${of}`, 30);
  const bans = useEach<{ bans: Ban[] }>("bans", 30);
  const work = useWork();
  const stats = useMemo(() => data && data.queries.length > 0 ? statistics(data.queries, Date.now() / 1000) : null, [data]);
  const ban = shared(bans.here).find((one) => one.ip === ip);
  const isAll = ban?.lacks.length === 0;
  const tables: Tables[] = [
    [["names", "নাম", "queries", `queries?${of}&name`], ["blocked_names", "Block হওয়া নাম", "blocked", `queries?${of}&status=blocked&name`]],
    [["tenants", "Tenant", "queries", "tenants?code"], ["types", "ধরন", "queries", `queries?${of}&type`], ["status", "ফল", "queries", `queries?${of}&status`]],
  ];
  return (
    <>
      <div className="top">
        <h1><small className="soft">Client</small>{ip}</h1>
        {bans.here.some(({ data }) => data) && !isAll && <button className="btn kill" onClick={() => setBanning(true)}><Icon name="wall" />Ban করুন</button>}
      </div>
      <Problem error={error ?? work.error} />
      {ban && (
        <div className="warns">
          <div className="row">
            <Text icon="wall" title={isAll ? "Ban আছে" : `Ban আছে, ${only(ban.has)}`} note={[ban.reason, left(ban)].filter(Boolean).join(", ")} />
            <button className="btn" disabled={work.isBusy} onClick={() => void work.run(() => unban(ban, bans.reload))}>Unban</button>
          </div>
        </div>
      )}
      {data?.queries.length === 0 && <p className="empty">এই IP থেকে জমা থাকা কোনো query নেই।</p>}
      {data && stats && (
        <>
          <section className="panel">
            <Figures value={metric} options={figures(stats)} onChange={setMetric} />
            <Traffic stats={stats} metric={metric} />
            <p className="note">{data.next ? "শেষ" : "জমা থাকা"} {count(data.queries.length)}টা query-র হিসাব, {day(stats.first!, true)} থেকে</p>
          </section>
          <div className="tops">{tables.map((one) => <Top key={one[0]![0]} stats={stats} tables={one} />)}</div>
          <div className="top last">
            <h2>শেষ query</h2>
            <a className="btn" href={`#/queries?${of}`}>সব দেখুন</a>
          </div>
          <QueryTable queries={data.queries.slice(0, 10)} />
        </>
      )}
      {isBanning && <BanSheet ip={ip} at={bans.here.map(({ server }) => server)} onClose={() => setBanning(false)} onChange={bans.reload} />}
    </>
  );
}

const figures = ({ total }: Stats): [Metric, string, string][] => [
  ["queries", "Query", short(total.queries)],
  ["blocked", "Block", share(total.blocked, total.queries)],
  ["cached", "Cache", share(total.cached, total.queries)],
  ["average_ms", "গড় সময়", ms(total.average_ms)],
];
