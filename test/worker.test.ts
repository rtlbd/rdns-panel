import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair, type JWTVerifyGetKey } from "jose";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { handle, type Env } from "../src/worker/index";

const env: Env = {
  RDNS_API_URL: "https://dns.example",
  RDNS_API_TOKEN: "secret-token",
  ACCESS_TEAM_DOMAIN: "team.cloudflareaccess.com",
  ACCESS_AUD: "panel",
};
let keys: JWTVerifyGetKey;
let sign: (audience?: string, issuer?: string, expires?: string) => Promise<string>;

beforeAll(async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), alg: "RS256" }] });
  sign = (audience = "panel", issuer = "https://team.cloudflareaccess.com", expires = "1h") =>
    new SignJWT({ email: "a@example" })
      .setProtectedHeader({ alg: "RS256" })
      .setAudience(audience)
      .setIssuer(issuer)
      .setExpirationTime(expires)
      .sign(privateKey);
});
afterEach(() => vi.unstubAllGlobals());

function server(answer: () => Response | Promise<Response>) {
  const calls = vi.fn(async (_url: URL, _init: RequestInit) => answer());
  vi.stubGlobal("fetch", calls);
  return calls;
}

function ask(path: string, token?: string, settings = env, init: RequestInit = {}) {
  const headers: Record<string, string> = token ? { "Cf-Access-Jwt-Assertion": token } : {};
  return handle(new Request(`https://panel.example${path}`, { ...init, headers }), settings, () => keys);
}

test("passes requests on with the token", async () => {
  const calls = server(() => Response.json({ ok: true }, { headers: { "Set-Cookie": "a=b" } }));
  const answer = await ask("/api/v1/stats?hours=1", await sign());
  expect(answer.status).toBe(200);
  expect(await answer.json()).toEqual({ ok: true });
  expect(answer.headers.get("Set-Cookie")).toBeNull();
  const [url, init] = calls.mock.calls[0]!;
  expect(String(url)).toBe("https://dns.example/api/v1/stats?hours=1");
  const headers = init.headers as Headers;
  expect(headers.get("Authorization")).toBe("Bearer secret-token");
  expect(headers.get("Cf-Access-Jwt-Assertion")).toBeNull();
});

test("only lets in who is signed in", async () => {
  const calls = server(() => Response.json({}));
  const wrong = [
    undefined,
    "garbage",
    await sign("other"),
    await sign("panel", "https://other.cloudflareaccess.com"),
    await sign("panel", undefined, "-1h"),
  ];
  for (const token of wrong) expect((await ask("/api/v1/status", token)).status).toBe(401);
  const open = { ...env, ACCESS_AUD: undefined };
  expect((await ask("/api/v1/status", await sign(), open)).status).toBe(503);
  // The setting for development does nothing elsewhere.
  const development = { ...open, DEV_WITHOUT_ACCESS: "true" };
  expect((await ask("/api/v1/status", undefined, development)).status).toBe(503);
  expect(calls).not.toHaveBeenCalled();
  const local = new Request("http://localhost:8787/api/v1/status");
  expect((await handle(local, development)).status).toBe(200);
});

test("only passes on what the panel uses", async () => {
  const calls = server(() => Response.json({}));
  const token = await sign();
  for (const path of ["/api/v1/other", "/api/v1/status/", "/api/v1/../../routedns/vars", "/api/"]) {
    expect((await ask(path, token)).status).toBe(404);
  }
  expect((await ask("/api/v1/status", token, env, { method: "POST" })).status).toBe(405);
  expect(calls).not.toHaveBeenCalled();
});

test("explains problems with the server", async () => {
  const token = await sign();
  for (const answer of [
    () => Promise.reject(new Error("down")),
    () => Response.json({ error: "wrong or missing token" }, { status: 401 }),
    () => new Response("<html>", { headers: { "Content-Type": "text/html" } }),
  ]) {
    server(answer);
    const result = await ask("/api/v1/status", token);
    expect(result.status).toBe(502);
    expect(await result.text()).not.toContain("secret-token");
  }
  server(() => Response.json({ error: "hours must be 1 to 24" }, { status: 400 }));
  expect((await ask("/api/v1/stats?hours=99", token)).status).toBe(400);
});
