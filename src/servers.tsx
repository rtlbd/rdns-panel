import { useData, type ServerStatus, type Stats, type Upstream } from "./api";
import { count, duration, ms, plural, share } from "./format";
import { t } from "./lang";
import { Links } from "./links";
import { Icon } from "./icons";
import { Problem } from "./parts";
import { forget, hostOf, nameOf } from "./server";
import { ServerList, type Known } from "./switch";

const sum = (values: Record<string, number>) => Object.values(values).reduce((a, b) => a + b, 0);
const list = (values: Record<string, number>) =>
  Object.entries(values).sort(([, a], [, b]) => b - a).map(([name, value]) => `${name} ${count(value)}`).join(", ");

export function Servers({ server, address, known }: { server: ServerStatus | null; address: string; known: Known }) {
  const { data, error } = useData<{ upstreams: Upstream[] }>("upstreams", 10);
  const { data: stats } = useData<Stats>("stats?hours=1&top=100", 10);
  const recent = new Map(stats?.top.upstreams.map((row) => [row.value, row]));
  return (
    <>
      <div className="top"><h1>{t("সার্ভার", "Server")}</h1></div>
      <section className="panel"><ServerList current={address} known={known} /></section>
      <h2 className="sub">{nameOf(address)}</h2>
      <Problem error={error} />
      {server && (
        <div className="settings">
          <section>
            <h2>{t("অবস্থা", "Status")}</h2>
            <dl className="kv">
              <div><dt>{t("ঠিকানা", "Address")}</dt><dd>{hostOf(address)}</dd></div>
              <div><dt>{t("চলছে", "Running for")}</dt><dd>{duration((Date.now() - Date.parse(server.started_at)) / 1000)}</dd></div>
              <div><dt>routedns-rs</dt><dd>{server.version}</dd></div>
              <div><dt>{t("খোলা সংযোগ", "Open connections")}</dt><dd>{count(server.connections)}</dd></div>
              {Object.entries(server.certificates ?? {}).map(([file, days]) => (
                <div key={file}>
                  <dt>{t("সার্টিফিকেট", "Certificate")} <small>{file}</small></dt>
                  <dd>{days < 14 ? <span className="pill rate_limited">{days < 0 ? t("মেয়াদ শেষ", "Expired") : t(`${days} দিন বাকি`, `${plural(days, "day", "days")} left`)}</span> : t(`${days} দিন বাকি`, `${plural(days, "day", "days")} left`)}</dd>
                </div>
              ))}
              <div><dt>{t("যা জমা থাকে", "What is kept")}</dt><dd>{t(<>শেষ {count(server.history.queries)}টা query, {server.history.days} দিনের হিসাব</>, <>The last {plural(server.history.queries, "query", "queries")}, numbers of {plural(server.history.days, "day", "days")}</>)}</dd></div>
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
      <h2 className="sub">{t("Upstream", "Upstreams")}</h2>
      {data && data.upstreams.length > 0 && (
        <div className="panel table upstreams">
          <div className="head" aria-hidden="true"><span>{t("নাম", "Name")}</span><span>{t("উত্তর, চালুর পর", "Answers since the start")}</span><span>{t("1 ঘণ্টায়", "In 1 hour")}</span><span>{t("গড় সময়", "Average time")}</span></div>
          <ul>
            {data.upstreams.map((upstream) => {
              const errors = sum(upstream.errors);
              const last = recent.get(upstream.id);
              return (
                <li key={upstream.id} className="line">
                  <span className="name"><b>{upstream.id}</b><small>{upstream.protocol.toUpperCase()} {upstream.address}</small></span>
                  <span className="codes">
                    {errors / Math.max(upstream.queries, 1) > 0.01 && <span className="pill error">{t(<>ব্যর্থ {share(errors, upstream.queries)}</>, <>Failed {share(errors, upstream.queries)}</>)}</span>}
                    {upstream.queries > 0 ? list({ ...upstream.responses, ...upstream.errors }) : t("এখনো কোনো query যায়নি", "No queries yet")}
                  </span>
                  <span className="who">{count(last?.count ?? 0)}<small> {t("1 ঘণ্টায়", "in 1 hour")}</small></span>
                  <span className="ms">{ms(last?.average_ms ?? null)}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {data?.upstreams.length === 0 && <p className="empty">{t("কনফিগে কোনো upstream নেই", "The configuration has no upstreams")}</p>}
      {known.status.length > 1 && <button className="btn kill more" onClick={() => forget(address)}>{t(<><Icon name="close" />{nameOf(address)} প্যানেল থেকে সরান</>, <><Icon name="close" />Remove {nameOf(address)} from the panel</>)}</button>}
    </>
  );
}
