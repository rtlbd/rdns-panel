import { useData, type ServerStatus, type Stats, type Upstream } from "./api";
import { count, duration, ms, share } from "./format";
import { Problem } from "./parts";

const sum = (values: Record<string, number>) => Object.values(values).reduce((a, b) => a + b, 0);
const list = (values: Record<string, number>) =>
  Object.entries(values).sort(([, a], [, b]) => b - a).map(([name, value]) => `${name} ${count(value)}`).join(", ");

export function Servers({ server, host }: { server: ServerStatus | null; host: string }) {
  const { data, error } = useData<{ upstreams: Upstream[] }>("upstreams", 10);
  const { data: stats } = useData<Stats>("stats?hours=1&top=100", 10);
  const recent = new Map(stats?.top.upstreams.map((row) => [row.value, row]));
  return (
    <>
      <div className="top"><h1>সার্ভার</h1></div>
      <Problem error={error} />
      {server && (
        <div className="servers">
          <div className="card">
            <div className="now">
              <div>
                <h2>{host}</h2>
                <small className="soft">routedns-rs</small>
              </div>
              <span className={`pill ${error ? "error" : "ok"}`}>{error ? "সাড়া নেই" : "চালু"}</span>
            </div>
            <dl className="kv">
              <div><dt>চলছে</dt><dd>{duration((Date.now() - Date.parse(server.started_at)) / 1000)}</dd></div>
              <div><dt>ভার্সন</dt><dd>{server.version}</dd></div>
              <div><dt>খোলা সংযোগ</dt><dd>{count(server.connections)}</dd></div>
            </dl>
            {Object.entries(server.certificates ?? {}).map(([file, days]) => (
              <p key={file} className="cert">
                <span className={`pill ${days < 14 ? "rate_limited" : "ok"}`}>{days < 0 ? "সার্টিফিকেটের মেয়াদ শেষ" : `সার্টিফিকেট ${days} দিন বাকি`}</span>
                <small className="soft">{file}</small>
              </p>
            ))}
          </div>
          <div className="card">
            <h2>যেখানে query নেয়</h2>
            <ul className="rows">
              {server.listeners.map((listener) => (
                <li key={listener.id} className="row">
                  <span className="text">
                    <b>{listener.id}</b>
                    <small>{listener.address}</small>
                  </span>
                  {listener.protocol.toLowerCase() !== listener.id.toLowerCase() && <span className="soft">{listener.protocol.toUpperCase()}</span>}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      <h2 className="sub">Upstream</h2>
      <div className="servers">
        {data?.upstreams.map((upstream) => {
          const errors = sum(upstream.errors);
          const isFailing = errors / Math.max(upstream.queries, 1) > 0.01;
          return (
            <div key={upstream.id} className="card">
              <div className="now">
                <div>
                  <h2>{upstream.id}</h2>
                  <small className="soft">{upstream.protocol.toUpperCase()}, {upstream.address}</small>
                </div>
                {isFailing && <span className="pill error">ব্যর্থ {share(errors, upstream.queries)}</span>}
              </div>
              <dl className="kv">
                <div><dt>গড়, 1 ঘণ্টা</dt><dd>{ms(recent.get(upstream.id)?.average_ms ?? null)}</dd></div>
                <div><dt>উত্তর, 1 ঘণ্টা</dt><dd>{count(recent.get(upstream.id)?.count ?? 0)}</dd></div>
                <div><dt>চালুর পর</dt><dd>{count(upstream.queries)}</dd></div>
              </dl>
              {upstream.queries > 0 && <p className="codes"><small className="soft">{list({ ...upstream.responses, ...upstream.errors })}</small></p>}
            </div>
          );
        })}
      </div>
      {data?.upstreams.length === 0 && <p className="empty">কনফিগে কোনো upstream নেই</p>}
      {server && <p className="note">শেষ {count(server.history.queries)}টা query আর {server.history.days} দিনের হিসাব রাখা হয়।</p>}
    </>
  );
}
