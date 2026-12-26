import { describe, expect, it } from "vitest";
import { canUndo, isWrong, partsOf, stateOf, whyDown, writeServer, type Route } from "./routes";

const route = (servers: [string, boolean | null][], current: number, more: Partial<Route> = {}): Route => ({
  name: "*.a.example",
  servers: servers.map(([server, up], index) => ({ server, up, current: index === current, checked_at: null, ms: null, error: null })),
  note: "",
  since: null,
  listed: true,
  ...more,
});

describe("servers of a name", () => {
  it("says what a server is", () => {
    expect(partsOf("192.0.2.1:443")).toEqual({ kind: "plain", address: "192.0.2.1:443", hasLogin: false });
    expect(partsOf("socks5://***@192.0.2.2:1080")).toEqual({ kind: "socks", address: "192.0.2.2:1080", hasLogin: true });
    expect(partsOf("http://[2001:db8::1]:8080")).toEqual({ kind: "http", address: "[2001:db8::1]:8080", hasLogin: false });
    expect(partsOf("direct").kind).toBe("site");
  });

  it("writes what the server understands", () => {
    expect(writeServer("plain", " 192.0.2.1 ", "", "")).toBe("192.0.2.1");
    expect(writeServer("plain", "192.0.2.1:443", "left", "over")).toBe("192.0.2.1:443");
    expect(writeServer("socks", "192.0.2.2:1080", "me", "a@b:c")).toBe("socks5://me:a@b:c@192.0.2.2:1080");
    expect(writeServer("http", "[2001:db8::1]:8080", "", "")).toBe("http://[2001:db8::1]:8080");
    expect(writeServer("plain", "socks5://me:p@ss@192.0.2.2:1080/", "", "")).toBe("socks5://me:p@ss@192.0.2.2:1080");
    expect(writeServer("plain", "http://192.0.2.2:80", "", "")).toBe("http://192.0.2.2:80");
    for (const wrong of ["", "proxy.example", "192.0.2.1:0", "192.0.2.1:70000", "192.0.2.1:x"]) expect(() => writeServer("plain", wrong, "", ""), wrong).toThrow();
    expect(() => writeServer("socks", "192.0.2.2", "", "")).toThrow("port");
    expect(() => writeServer("socks", "192.0.2.2:1080", "me", "")).toThrow("দুটোই");
  });

  it("says how a name is doing", () => {
    expect(stateOf(route([["192.0.2.1", true], ["direct", null]], 0))).toBe("ok");
    expect(stateOf(route([["192.0.2.1", false], ["direct", null]], 1))).toBe("backup");
    expect(stateOf(route([["192.0.2.1", false]], -1))).toBe("down");
    expect(stateOf(route([["192.0.2.1", null]], 0))).toBe("waiting");
    expect(stateOf(route([["direct", null]], 0))).toBe("ok");
    expect(stateOf(route([["192.0.2.1", true]], 0, { listed: false }))).toBe("unused");
    expect(isWrong(route([["192.0.2.1", true], ["192.0.2.2", false]], 0))).toBe(true);
    expect(isWrong(route([["192.0.2.1", true], ["direct", null]], 0))).toBe(false);
  });

  it("says why a server doesn't work", () => {
    expect(whyDown("Connection refused (os error 111)")).toBe("port বন্ধ");
    expect(whyDown("timed out")).toBe("সাড়া নেই");
    expect(whyDown("No route to host (os error 113)")).toBe("সেখানে যাওয়ার পথ নেই");
    expect(whyDown("something new")).toBe("something new");
  });

  it("knows when a login would be lost", () => {
    const login = "socks5://***@192.0.2.2:1080";
    const before = route([[login, true], ["direct", null]], 0);
    expect(canUndo(before, ["direct", login], [before])).toBe(true);
    expect(canUndo(before, ["direct"], [before])).toBe(false);
    expect(canUndo(before, [], [before, route([[login, true]], 0, { name: "*.b.example" })])).toBe(true);
    expect(canUndo(route([["192.0.2.1", true]], 0), [], [])).toBe(true);
  });
});
