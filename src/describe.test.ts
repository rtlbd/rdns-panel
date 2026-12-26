import { expect, test } from "vitest";
import { describe } from "./describe";

const about = (id: string, text: string) => {
  const { title, about } = describe({ id, text, since: "2026-12-25T00:00:00Z" });
  return [title, about];
};

test("says what an alert is about", () => {
  expect(about("disk:/data", "The disk with /data is 92% full.")).toEqual(["Disk প্রায় ভরা", "/data"]);
  expect(about("memory", "92% of the memory is in use.")).toEqual(["RAM প্রায় ভরা", ""]);
  expect(about("dns:google-dns", 'Most questions to the DNS servers of "google-dns" fail.')).toEqual(["DNS সার্ভার উত্তর দিচ্ছে না", "google-dns"]);
  expect(about("incoming:2001:db8::7", "The server 2001:db8::7 doesn't ask this one any more.")[1]).toBe("2001:db8::7");
  expect(about("route:https:bd", 'Most sites can\'t be reached through the route "bd" of "https".')[1]).toBe("bd");
});

test("doesn't show the address of a list", () => {
  const text = 'The list "example.com/ads.txt" of "ads" can\'t be loaded, so it is missing: timeout';
  expect(about("list:ads:https://example.com/ads.txt?key=secret", text)).toEqual(["List লোড হচ্ছে না", "example.com/ads.txt"]);
});

test("shows what it doesn't know as it is", () => {
  expect(about("moon:full", "The moon is full.")).toEqual(["The moon is full.", ""]);
  expect(about("constructor", "Odd.")).toEqual(["Odd.", ""]);
});
