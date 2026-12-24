/** Splits a stream of server-sent events. `onData` is also called for comments. */
export async function* events(body: ReadableStream<Uint8Array>, onData: () => void) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return;
      onData();
      text += decoder.decode(value, { stream: true });
      const parts = text.split("\n\n");
      text = parts.pop()!;
      for (const part of parts) {
        const fields = new Map(
          part.split("\n").map((line) => {
            const [name = "", ...rest] = line.split(": ");
            return [name, rest.join(": ")];
          }),
        );
        const data = fields.get("data");
        if (data !== undefined) yield { type: fields.get("event") ?? "message", data };
      }
    }
  } finally {
    reader.releaseLock();
  }
}
