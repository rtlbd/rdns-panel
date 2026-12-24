// Passes requests of the panel on to routedns-rs. The token of its API stays
// here, and only people that Cloudflare Access has let in get an answer.

import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

export interface Env {
  /** Where the admin listener of routedns-rs is, such as a Cloudflare Tunnel. */
  RDNS_API_URL?: string;
  RDNS_API_TOKEN?: string;
  /** Such as `example.cloudflareaccess.com`. */
  ACCESS_TEAM_DOMAIN?: string;
  /** The "Application Audience (AUD) Tag" of the panel in Access. */
  ACCESS_AUD?: string;
  /** A service token, if Access protects the tunnel as well. */
  ORIGIN_ACCESS_CLIENT_ID?: string;
  ORIGIN_ACCESS_CLIENT_SECRET?: string;
  DEV_WITHOUT_ACCESS?: string;
}

/** All that the panel uses. */
const PATHS = /^\/api\/v1\/(status|stats|queries|queries\/live|upstreams)$/;

const keys = new Map<string, JWTVerifyGetKey>();

function keysOf(team: string): JWTVerifyGetKey {
  let found = keys.get(team);
  if (!found) {
    found = createRemoteJWKSet(new URL(`https://${team}/cdn-cgi/access/certs`));
    keys.set(team, found);
  }
  return found;
}

function problem(status: number, error: string): Response {
  return Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

/** The answer for those who may not see anything, or `undefined`. */
async function refuse(request: Request, env: Env, getKeys: typeof keysOf) {
  const { hostname } = new URL(request.url);
  const isLocal = hostname === "localhost" || hostname === "127.0.0.1";
  if (isLocal && env.DEV_WITHOUT_ACCESS === "true") return;
  const { ACCESS_TEAM_DOMAIN: team, ACCESS_AUD: audience } = env;
  // Without them the panel would be open to everyone.
  if (!team || !audience) return problem(503, "Cloudflare Access isn't configured");
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) return problem(401, "not signed in");
  try {
    await jwtVerify(token, getKeys(team), { issuer: `https://${team}`, audience, algorithms: ["RS256"] });
  } catch {
    return problem(401, "not signed in");
  }
}

export async function handle(request: Request, env: Env, getKeys = keysOf): Promise<Response> {
  const refused = await refuse(request, env, getKeys);
  if (refused) return refused;
  const { pathname, search } = new URL(request.url);
  if (!PATHS.test(pathname)) return problem(404, "not found");
  if (request.method !== "GET") return problem(405, "method not allowed");
  if (!env.RDNS_API_URL || !env.RDNS_API_TOKEN) return problem(503, "the server isn't configured");

  const headers = new Headers({ Authorization: `Bearer ${env.RDNS_API_TOKEN}` });
  if (env.ORIGIN_ACCESS_CLIENT_ID && env.ORIGIN_ACCESS_CLIENT_SECRET) {
    headers.set("CF-Access-Client-Id", env.ORIGIN_ACCESS_CLIENT_ID);
    headers.set("CF-Access-Client-Secret", env.ORIGIN_ACCESS_CLIENT_SECRET);
  }
  let answer: Response;
  try {
    const url = new URL(pathname + search, env.RDNS_API_URL);
    // Live queries end when the browser leaves.
    answer = await fetch(url, { headers, redirect: "manual", signal: request.signal });
  } catch {
    return problem(502, "routedns-rs can't be reached");
  }
  // That is about our token, not about the user.
  if (answer.status === 401) return problem(502, "routedns-rs doesn't accept the token");
  const type = answer.headers.get("Content-Type") ?? "";
  if (!/^(application\/json|text\/event-stream)\b/.test(type)) {
    return problem(502, "something else than routedns-rs answered");
  }
  return new Response(answer.body, {
    status: answer.status,
    headers: { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

export default { fetch: (request, env) => handle(request, env) } satisfies ExportedHandler<Env>;
