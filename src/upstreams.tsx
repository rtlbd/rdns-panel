import { useData, type Stats, type Upstream } from "./api";
import { count, ms, share } from "./format";
import { Card, Problem } from "./parts";

const sum = (values: Record<string, number>) => Object.values(values).reduce((a, b) => a + b, 0);
const list = (values: Record<string, number>) =>
  Object.entries(values).sort(([, a], [, b]) => b - a).map(([name, value]) => `${name} ${count(value)}`).join(", ");

export function Upstreams() {
  const { data, error } = useData<{ upstreams: Upstream[] }>("upstreams", 10);
  const { data: stats } = useData<Stats>("stats?hours=1&top=100", 10);
  const recent = new Map(stats?.top.upstreams.map((row) => [row.value, row]));
  return (
    <>
      <div className="title"><h1>Upstream servers</h1></div>
      <Problem error={error} />
      <div className="servers">
        {data?.upstreams.map((server) => {
          const errors = sum(server.errors);
          const now = recent.get(server.id);
          return (
            <Card key={server.id} title={server.id} note={<span className="tag">{server.protocol.toUpperCase()}</span>}>
              <p className="address">{server.address}</p>
              <dl className="figures">
                <div><dt>Average (1 h)</dt><dd>{ms(now?.average_ms ?? null)}</dd></div>
                <div><dt>Answers (1 h)</dt><dd>{count(now?.count ?? 0)}</dd></div>
                <div><dt>Failed</dt><dd>{share(errors, server.queries)}</dd></div>
              </dl>
              <dl className="lines">
                <div><dt>Queries since start</dt><dd>{count(server.queries)}</dd></div>
                <div><dt>Response codes</dt><dd>{list(server.responses) || "–"}</dd></div>
                <div><dt>Errors</dt><dd>{list(server.errors) || "None"}</dd></div>
              </dl>
            </Card>
          );
        })}
      </div>
      {data?.upstreams.length === 0 && <p className="empty">The configuration has no upstream servers</p>}
    </>
  );
}
