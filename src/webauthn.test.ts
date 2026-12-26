import { expect, test, vi } from "vitest";

vi.stubGlobal("window", {});
const { decode, encode } = await import("./webauthn");

test("bytes are sent as base64 for URLs, without padding", () => {
  // From RFC 4648, and the two characters that differ from base64
  for (const [bytes, text] of [[[], ""], [[0x66], "Zg"], [[0x66, 0x6f], "Zm8"], [[0xfb, 0xff], "-_8"]] as const) {
    expect(encode(new Uint8Array(bytes))).toBe(text);
    expect([...decode(text)]).toEqual([...bytes]);
  }
});
