import { useState, type ReactNode } from "react";
import { useData, type Row, type Stats } from "./api";
import { QueryChart } from "./chart";
import { count, ms, share, short } from "./format";
import { Card, Choice, Problem } from "./parts";

const RANGES = [["1", "1 hour"], ["6", "6 hours"], ["24", "24 hours"]] as const;
type Range = (typeof RANGES)[number][0];

export function Overview() {
  const [hours, setHours] = useState<Range>("24");
  const { data, error, isStale } = useData<Stats>(`stats?hours=${hours}&top=8`, 10);
  return (
    <>
      <div className="title">
        <h1>Overview</h1>
        <Choice label="Time range" value={hours} options={RANGES} onChange={setHours} />
      </div>
      <Problem error={error} />
      {data && (
        <div className={isStale ? "stale" : ""}>
          <Numbers stats={data} />
          <Card title="Queries over time">
            <QueryChart points={data.series} step={data.step_seconds} />
          </Card>
          <Lists stats={data} />
        </div>
      )}
    </>
  );
}

function Numbers({ stats: { total } }: { stats: Stats }) {
  const tiles: [string, string, string][] = [
    ["Queries", short(total.queries), `${count(total.errors)} failed, ${count(total.rate_limited)} rate limited`],
    ["Blocked", share(total.blocked, total.queries), `${count(total.blocked)} queries`],
    ["From cache", share(total.cached, total.queries), `${count(total.cached)} queries`],
    ["Average response time", ms(total.average_ms), "including answers from the cache"],
  ];
  return (
    <div className="tiles">
      {tiles.map(([label, value, note]) => (
        <div key={label} className="card tile">
          <h2>{label}</h2>
          <strong>{value}</strong>
          <p>{note}</p>
        </div>
      ))}
    </div>
  );
}

function Lists({ stats: { top } }: { stats: Stats }) {
  const time = (row: Row) => ms(row.average_ms);
  return (
    <div className="grid">
      <Ranking title="Most queried names" rows={top.names} link="name" />
      <Ranking title="Most blocked names" rows={top.blocked_names} link="name" extra="status=blocked" color="blocked" />
      <Ranking title="Most active clients" rows={top.clients} link="client" />
      <Ranking title="Answers by upstream server" rows={top.upstreams} detail={time} detailName="Average" />
      <Ranking title="Lists that blocked" rows={top.lists} color="blocked" />
      <Ranking title="Record types" rows={top.types} link="type" />
      {top.tenants.length > 0 && <Ranking title="Most active tenants" rows={top.tenants} link="tenant" />}
    </div>
  );
}

function Ranking(props: {
  title: string;
  rows: Row[];
  /** The filter of the query log for a value. */
  link?: string;
  extra?: string;
  color?: "allowed" | "blocked";
  detail?: (row: Row) => ReactNode;
  detailName?: string;
}) {
  const { rows, link, extra, detail } = props;
  const most = rows[0]?.count ?? 1;
  return (
    <Card title={props.title}>
      {rows.length === 0 && <p className="empty">Nothing yet in this period</p>}
      <table className="ranking">
        <thead className="hidden">
          <tr>
            <th>Value</th>
            {detail && <th>{props.detailName}</th>}
            <th>Queries</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.value}>
              <td title={row.value}>
                {link ? (
                  <a href={`#/queries?${link}=${encodeURIComponent(row.value)}${extra ? `&${extra}` : ""}`}>{row.value}</a>
                ) : (
                  <span>{row.value}</span>
                )}
                <i className={`bar ${props.color ?? "allowed"}`} style={{ width: `${(100 * row.count) / most}%` }} />
              </td>
              {detail && <td className="number muted">{detail(row)}</td>}
              <td className="number">{count(row.count)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
