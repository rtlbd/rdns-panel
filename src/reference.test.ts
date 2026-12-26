import { describe, expect, it } from "vitest";
import { API, curl, fill, PARTS, withQuery } from "./reference";

describe("requests to the API", () => {
  it("fills in paths and parameters", () => {
    expect(fill("bd/names/:name", { name: " *.a.example " })).toBe("bd/names/*.a.example");
    expect(fill("bans/:ip", { ip: "2001:db8::1" })).toBe("bans/2001%3Adb8%3A%3A1");
    expect(fill("bans/:ip", {})).toBe("bans/");
    expect(withQuery("stats", { hours: "24", top: "" })).toBe("stats?hours=24");
    expect(withQuery("queries", { name: " " })).toBe("queries");
  });

  it("writes commands for a shell", () => {
    const text = curl("https://dns.example.com", { method: "PUT", path: "bans/:ip", does: "" }, "bans/192.0.2.1", '{"reason":"it\'s spam"}');
    expect(text).toBe(`curl -sS -X PUT 'https://dns.example.com/api/v1/bans/192.0.2.1' \\\n  -H "X-API-Key: $ADMIN_KEY" \\\n  -d '{"reason":"it'\\''s spam"}'`);
  });

  it("has an example for each part of a path", () => {
    const all = API.flatMap(([, requests]) => requests);
    for (const { path } of all) for (const [, part] of path.matchAll(/:(\w+)/g)) expect(PARTS, path).toHaveProperty(part!);
    expect(new Set(all.map(({ method, path }) => `${method} ${path}`)).size).toBe(all.length);
  });
});
