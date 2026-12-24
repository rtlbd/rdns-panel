import { expect, test } from "vitest";
import { events } from "./events";
import { parseAddress } from "./server";

test("events are found however the stream is split", async () => {
  const text = ': connected\n\nid: 1\ndata: {"name":"a: ü"}\n\n: nothing new\n\nevent: lost\ndata: 5\n\nid: 2\ndata: {';
  const bytes = new TextEncoder().encode(text);
  for (const size of [1, 2, 7, 1000]) {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let at = 0; at < bytes.length; at += size) controller.enqueue(bytes.slice(at, at + size));
        controller.close();
      },
    });
    let calls = 0;
    const found = [];
    for await (const event of events(body, () => void calls++)) found.push(event);
    expect(found).toEqual([
      { type: "message", data: '{"name":"a: ü"}' },
      { type: "lost", data: "5" },
    ]);
    expect(calls).toBe(Math.ceil(bytes.length / size));
  }
});

test("addresses of servers", () => {
  expect(parseAddress(" dns.example.com/ ")).toBe("https://dns.example.com");
  expect(parseAddress("https://example.com/dns/")).toBe("https://example.com/dns");
  expect(parseAddress("localhost:8080")).toBe("http://localhost:8080");
  for (const bad of ["", "https://", "http://dns.example.com", "a b"]) {
    expect(() => parseAddress(bad), bad).toThrow();
  }
});
