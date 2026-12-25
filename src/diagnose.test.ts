import { expect, test } from "vitest";
import type { Diagnosis } from "./api";
import { explain } from "./diagnose";

const NOTHING = { unban: () => {}, unsuspend: () => {}, give: () => {} };
const fine: Diagnosis = {
  code: "hx359r",
  status: "active",
  expires_at: "2027-06-19T00:00:00Z",
  problems: [],
  last_seen: { ip: "198.51.100.7", listener: "DoT", at: "2026-12-25T00:00:00Z" },
  last_refused: null,
  passes: [],
  refused: [],
};
const shown = (changes: Partial<Diagnosis>, ip = "", hasDns = true) => explain({ ...fine, ...changes }, ip, hasDns, NOTHING).map(({ isGood, wrong }) => wrong ?? isGood);

test("says which step is wrong", () => {
  expect(shown({})).toEqual([true, true, true, true, true]);
  expect(shown({ status: "unknown", problems: [{ id: "unknown", text: "" }] })).toEqual(["এমন tenant নেই"]);
  expect(shown({ status: "inactive", problems: [{ id: "expired", text: "" }] })).toEqual(["মেয়াদ শেষ", true, true, true, null]);
  expect(shown({ status: "inactive", problems: [{ id: "no-date", text: "" }] })[0]).toBe("মেয়াদের তারিখ নেই");
  expect(shown({ last_seen: null, problems: [{ id: "banned", text: "198.51.100.7 is banned" }] })).toEqual([true, "IP ban করা আছে", true, null, null]);
  expect(shown({ last_seen: null, problems: [{ id: "not-seen", text: "" }] })).toEqual([true, null, true, "কোনো ডিভাইস যুক্ত হয়নি", null]);
});

test("offers a pass only for a known address", () => {
  const problems = [{ id: "no-pass", text: "198.51.100.5 has no pass: …" }];
  expect(shown({ problems }, "198.51.100.5").at(-1)).toBe("এই IP-র pass নেই");
  expect(explain({ ...fine, problems }, "198.51.100.5", true, NOTHING).at(-1)!.action).toBeDefined();
  expect(shown({ problems }).at(-1)).toBe("কোনো IP-র pass নেই");
  expect(explain({ ...fine, problems }, "", true, NOTHING).at(-1)!.action).toBeUndefined();
});

test("leaves the proxy out where there is none", () => {
  expect(shown({ passes: null })).toEqual([true, true, true, true]);
});

test("doesn't speak of what a server with only the proxy can't know", () => {
  const pass = { ip: "198.51.100.7", tenant: "hx359r", verdict: "ok", connected: true, seen_at: "2026-12-25T00:00:00Z" } as const;
  expect(shown({ last_seen: null, passes: [pass] }, "", false)).toEqual([true, true, true]);
  expect(shown({ last_seen: null, status: "inactive", problems: [{ id: "expired", text: "" }] }, "", false)).toEqual(["মেয়াদ শেষ", null, null]);
});
