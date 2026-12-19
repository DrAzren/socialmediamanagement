import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/platforms/adapters/http", async (orig) => ({ ...(await orig<typeof import("@/lib/platforms/adapters/http")>()), sleep: async () => {} }));

import { graph } from "@/lib/platforms/adapters/meta-graph";
import { threadsAdapter } from "@/lib/platforms/adapters/threads";
import { PublishError, type PublishContext } from "@/lib/platforms/adapters/types";

const reply = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

afterEach(() => vi.unstubAllGlobals());

describe("Meta Graph error mapping", () => {
  it("maps expired tokens, rate limits and transient errors", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply(400, { error: { code: 190, message: "Session expired" } })));
    await expect(graph("https://graph.example/x")).rejects.toMatchObject({ authExpired: true });

    vi.stubGlobal("fetch", vi.fn(async () => reply(400, { error: { code: 4, message: "Too many calls" } }, { "retry-after": "120" })));
    const rl = await graph("https://graph.example/x").catch((e) => e);
    expect(rl).toBeInstanceOf(PublishError);
    expect(rl).toMatchObject({ rateLimited: true, retryable: true, retryAfterSec: 120 });

    vi.stubGlobal("fetch", vi.fn(async () => reply(500, { error: { code: 2, message: "Service unavailable" } })));
    await expect(graph("https://graph.example/x")).rejects.toMatchObject({ retryable: true, rateLimited: false });

    vi.stubGlobal("fetch", vi.fn(async () => reply(400, { error: { code: 100, message: "Invalid parameter" } })));
    await expect(graph("https://graph.example/x")).rejects.toMatchObject({ retryable: false });
  });
});

function ctx(over: Partial<PublishContext> = {}): PublishContext {
  return {
    postPlatformId: "pp1", platform: "THREADS", account: { id: "a1", externalId: "u1" }, accessToken: "tok", contentType: "TEXT",
    text: "Hello Threads", hashtags: [], settings: {}, media: [], state: {}, saveState: async () => {}, log: async () => {}, ...over,
  };
}

describe("Threads adapter", () => {
  it("publishes a text post only after the container is FINISHED and returns the real id + permalink", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string | URL, init?: RequestInit) => {
      const u = String(url);
      calls.push(`${init?.method ?? "GET"} ${u.split("?")[0]}`);
      if (u.includes("/u1/threads_publish")) return reply(200, { id: "post_99" });
      if (u.endsWith("/u1/threads") || u.includes("/u1/threads?")) return reply(200, { id: "container_1" });
      if (u.includes("/container_1")) return reply(200, { status: "FINISHED" });
      if (u.includes("/post_99")) return reply(200, { permalink: "https://www.threads.net/@me/post/abc" });
      return reply(404, { error: { message: "unexpected " + u } });
    }));
    const saved: Record<string, unknown>[] = [];
    const r = await threadsAdapter.publish(ctx({ saveState: async (s) => { saved.push(s); } }));
    expect(r).toMatchObject({ kind: "published", externalId: "post_99", url: "https://www.threads.net/@me/post/abc" });
    expect(saved[0]).toEqual({ containerId: "container_1" }); // persisted before publishing → no duplicate on crash
    expect(calls.findIndex((c) => c.includes("threads_publish"))).toBeGreaterThan(calls.findIndex((c) => c.includes("container_1")));
  });

  it("never reports success when Threads rejects the media", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string | URL) => {
      const u = String(url);
      if (u.includes("/container_1")) return reply(200, { status: "ERROR", error_message: "Unsupported media" });
      return reply(200, { id: "container_1" });
    }));
    await expect(threadsAdapter.publish(ctx())).rejects.toThrow(/Unsupported media/);
  });
});
