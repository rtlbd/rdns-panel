import { beforeEach, expect, test, vi } from "vitest";

const [DNS, PROXY] = ["https://dns-api.example.com", "https://proxy-api.example.com"];
const memory = () => {
  const map = new Map<string, string>();
  return { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => void map.set(key, value), removeItem: (key: string) => void map.delete(key) };
};
/** What the servers answer: a status, and maybe an error. `null` is a server that is off. */
let answers: Record<string, [status: number, error?: string] | null>;
let sent: string[];

async function load(servers: object = [{ url: PROXY, token: "p" }, { url: DNS, token: "d" }]) {
  vi.resetModules();
  sent = [];
  answers = {};
  vi.stubGlobal("window", { location: { origin: "https://panel.example.com" }, setTimeout: () => 0, clearTimeout: () => {} });
  vi.stubGlobal("sessionStorage", memory());
  vi.stubGlobal("localStorage", memory());
  sessionStorage.setItem("server", JSON.stringify(servers));
  sessionStorage.setItem("last-url", DNS);
  vi.stubGlobal("fetch", async (url: string, { method, headers }: { method: string; headers: Record<string, string> }) => {
    const { origin, pathname } = new URL(url);
    const answer = origin in answers ? answers[origin] : [200];
    if (!answer) throw new TypeError("no server");
    const path = pathname.replace("/api/v1/", "");
    if (path === "login") return Response.json(method === "GET" ? { has_account: true } : { token: "new" });
    sent.push(`${method} ${origin.slice(8).split("-")[0]} ${path} ${headers.authorization}`);
    return Response.json({ error: answer[1] }, { status: answer[0] });
  });
  return { ...(await import("./both")), ...(await import("./server")), ...(await import("./parts")) };
}
let panel: Awaited<ReturnType<typeof load>>;
beforeEach(async () => {
  panel = await load();
});
const ban = () => {
  const onChange = vi.fn();
  return { onChange, done: panel.everywhere({ text: "ban", work: (to) => panel.send("PUT", "bans/192.0.2.1", {}, to), onChange }) };
};

test("a change goes to every server, each with its own session", async () => {
  const { done, onChange } = ban();
  await done;
  expect(sent.sort()).toEqual(["PUT dns bans/192.0.2.1 Bearer d", "PUT proxy bans/192.0.2.1 Bearer p"]);
  expect(onChange).toHaveBeenCalledOnce();
  expect(panel.halfDone()).toBeNull();
});

test("a server that is off or refuses doesn't hide that it worked on the other", async () => {
  for (const answer of [null, [500, "no space left"] as [number, string]]) {
    answers = { [PROXY]: answer };
    const { done, onChange } = ban();
    await done;
    expect(onChange).toHaveBeenCalledOnce();
    expect(panel.halfDone()!.results.map(({ server, problem }) => [server.url, problem && panel.brief(problem)])).toEqual([[DNS, null], [PROXY, answer ? "no space left" : "সাড়া দিচ্ছে না"]]);
  }
});

test("nothing is said to be done if it isn't done anywhere", async () => {
  answers = { [DNS]: null, [PROXY]: [500, "no space left"] };
  const { done, onChange } = ban();
  await expect(done).rejects.toThrow("dns-api: সাড়া দিচ্ছে না proxy-api: no space left");
  expect(onChange).not.toHaveBeenCalled();
});

test("servers that aren't configured for it are left out", async () => {
  answers = { [PROXY]: [404, "[bans] isn't configured"] };
  await ban().done;
  expect(panel.halfDone()).toBeNull();
  // An unknown tenant is something else.
  answers = { [PROXY]: [404, "no such tenant"] };
  await ban().done;
  expect(panel.halfDone()).not.toBeNull();
});

test("a session that ends only ends there", async () => {
  answers = { [PROXY]: [401] };
  await ban().done;
  expect(panel.halfDone()!.results[1]!.problem).toBeInstanceOf(panel.Ended);
  expect(panel.allServers()).toEqual([{ url: DNS, token: "d" }, { url: PROXY, token: null }]);
  // Then nothing is sent there.
  sent = [];
  await ban().done;
  expect(sent).toEqual(["PUT dns bans/192.0.2.1 Bearer d"]);
});

test("an old request doesn't end a new session", async () => {
  answers = { [PROXY]: [401] };
  const old = panel.allServers()[1]!;
  await panel.signIn(PROXY, "login", {}, false);
  await expect(panel.send("GET", "bans", undefined, old)).rejects.toThrow();
  expect(panel.allServers()[1]).toEqual({ url: PROXY, token: "new" });
});

test("sessions are kept where they were asked to, also from before there were several", async () => {
  panel = await load({ url: DNS, token: "d" });
  expect(panel.allServers()).toEqual([{ url: DNS, token: "d" }]);
  await panel.signIn(PROXY, "login", {}, true);
  expect(JSON.parse(localStorage.getItem("server")!)).toEqual([{ url: PROXY, token: "new" }]);
  expect(localStorage.getItem("last-url")).toBeNull();
  panel.signOut();
  expect(JSON.stringify([sessionStorage.getItem("server"), localStorage.getItem("server")])).not.toMatch(/token\\":\\"/);
  panel.forget(DNS);
  expect(panel.allServers()).toEqual([{ url: PROXY, token: null }]);
});

test("names of servers", () => {
  const all = [DNS, PROXY, "https://dns-api.example.net", "http://127.0.0.1:8080"].map((url) => ({ url, token: null }));
  expect(all.map(({ url }) => panel.nameOf(url, all))).toEqual(["dns-api.example.com", "proxy-api", "dns-api.example.net", "127.0.0.1:8080"]);
});

test("a server that hasn't answered yet is changed as well", async () => {
  const { everyAnswer } = await import("./api");
  const servers = panel.allServers();
  const answer = { data: {}, error: null, brief: "", isMissing: false, isEnded: false };
  const waiting = everyAnswer(servers, { [DNS]: answer });
  expect([waiting.here.map(({ server }) => server.url), waiting.isReady]).toEqual([[DNS, PROXY], false]);
  const missing = everyAnswer(servers, { [DNS]: answer, [PROXY]: { ...answer, data: null, error: "x", isMissing: true } });
  expect([missing.here.map(({ server }) => server.url), missing.isReady]).toEqual([[DNS], true]);
});
