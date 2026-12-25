import { useData, type ServerStatus, type Stats, type Upstream } from "./api";
import { count, duration, ms, share } from "./format";
import { Links } from "./links";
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
        <div className="settings">
          <section>
            <h2>{host}</h2>
            <dl className="kv">
              <div><dt>অবস্থা</dt><dd><span className={`pill ${error ? "error" : "ok"}`}>{error ? "সাড়া নেই" : "চালু"}</span></dd></div>
              <div><dt>চলছে</dt><dd>{duration((Date.now() - Date.parse(server.started_at)) / 1000)}</dd></div>
              <div><dt>routedns-rs</dt><dd>{server.version}</dd></div>
              <div><dt>খোলা সংযোগ</dt><dd>{count(server.connections)}</dd></div>
              {Object.entries(server.certificates ?? {}).map(([file, days]) => (
                <div key={file}>
                  <dt>সার্টিফিকেট <small>{file}</small></dt>
                  <dd>{days < 14 ? <span className="pill rate_limited">{days < 0 ? "মেয়াদ শেষ" : `${days} দিন বাকি`}</span> : `${days} দিন বাকি`}</dd>
                </div>
              ))}
              <div><dt>যা জমা থাকে</dt><dd>শেষ {count(server.history.queries)}টা query, {server.history.days} দিনের হিসাব</dd></div>
            </dl>
          </section>
          <section>
            <h2>Listener</h2>
            <dl className="kv">
              {server.listeners.map((listener) => (
                <div key={listener.id}>
                  <dt>{listener.id}{listener.protocol.toLowerCase() !== listener.id.toLowerCase() && <small>{listener.protocol.toUpperCase()}</small>}</dt>
                  <dd>{listener.address}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      )}
      <Links />
      <h2 className="sub">Upstream</h2>
      {data && data.upstreams.length > 0 && (
        <div className="panel table upstreams">
          <div className="head" aria-hidden="true"><span>নাম</span><span>উত্তর, চালুর পর</span><span>1 ঘণ্টায়</span><span>গড় সময়</span></div>
          <ul>
            {data.upstreams.map((upstream) => {
              const errors = sum(upstream.errors);
              const last = recent.get(upstream.id);
              return (
                <li key={upstream.id} className="line">
                  <span className="name"><b>{upstream.id}</b><small>{upstream.protocol.toUpperCase()} {upstream.address}</small></span>
                  <span className="codes">
                    {errors / Math.max(upstream.queries, 1) > 0.01 && <span className="pill error">ব্যর্থ {share(errors, upstream.queries)}</span>}
                    {upstream.queries > 0 ? list({ ...upstream.responses, ...upstream.errors }) : "এখনো কোনো query যায়নি"}
                  </span>
                  <span className="who">{count(last?.count ?? 0)}<small> 1 ঘণ্টায়</small></span>
                  <span className="ms">{ms(last?.average_ms ?? null)}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {data?.upstreams.length === 0 && <p className="empty">কনফিগে কোনো upstream নেই</p>}
    </>
  );
}
