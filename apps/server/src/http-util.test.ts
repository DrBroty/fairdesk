import { describe, expect, test } from "bun:test";
import { body, readLimited } from "./http-util";

const streamed = (text: string) =>
  new Request("http://x/", {
    method: "POST",
    body: new ReadableStream({
      start(c) {
        const bytes = new TextEncoder().encode(text);
        for (let i = 0; i < bytes.length; i += 1000) c.enqueue(bytes.slice(i, i + 1000));
        c.close();
      },
    }),
    duplex: "half", // needed for stream bodies
  } as RequestInit);

describe("Body-Grenze ohne Content-Length (Audit 01.12.2026)", () => {
  test("passt → Text", async () => {
    expect(await readLimited(streamed("hallo"), 10)).toBe("hallo");
  });
  test("zu groß → null, auch ohne Content-Length", async () => {
    const req = streamed("a".repeat(5000));
    expect(req.headers.get("content-length")).toBeNull();
    expect(await readLimited(req, 2500)).toBeNull();
  });
  test("body(): zu großes JSON → null", async () => {
    expect(await body(streamed(JSON.stringify({ x: "a".repeat(5000) })), 1000)).toBeNull();
    expect(await body(streamed(JSON.stringify({ x: 1 })), 1000)).toEqual({ x: 1 });
  });
});
