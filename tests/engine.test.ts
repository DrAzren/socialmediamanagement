/**
 * Publishing-engine integration tests against the real PostgreSQL database (DATABASE_URL).
 * A throw-away user is created and deleted. The Threads adapter is replaced by a fake so no
 * network call is made – every outcome comes from the fake's explicit return value.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createPost } from "@/lib/posts";
import { claimJobs, enqueueJob, runDueJobs, schedulePost } from "@/lib/publishing/engine";
import { saveConnectedAccount } from "@/lib/publishing/tokens";
import { adapters } from "@/lib/platforms/adapters";
import { PublishError, type PlatformAdapter, type PublishResult } from "@/lib/platforms/adapters/types";

const run = process.env.DATABASE_URL ? describe : describe.skip;

run("publishing engine", () => {
  let userId = "";
  let accountId = "";
  const original = adapters.THREADS;
  let behaviour: () => Promise<PublishResult> = async () => ({ kind: "published", externalId: "fake_1" });
  let publishCalls = 0;

  beforeAll(async () => {
    const u = await db.user.create({ data: { email: `engine-test-${Date.now()}@test.local`, passwordHash: "x" } });
    userId = u.id;
    const fake: PlatformAdapter = { ...original, isConfigured: () => true, publish: async () => { publishCalls++; return behaviour(); } };
    adapters.THREADS = fake;
    const acc = await saveConnectedAccount(userId, { platform: "THREADS", externalId: `test-${Date.now()}`, name: "Test Threads", token: { accessToken: "test-token", expiresAt: new Date(Date.now() + 86400000) } });
    accountId = (acc as { id: string }).id;
  });

  afterAll(async () => {
    adapters.THREADS = original;
    if (userId) {
      await db.scheduledJob.deleteMany({ where: { postPlatform: { post: { userId } } } });
      await db.socialAccount.deleteMany({ where: { userId } });
      await db.user.delete({ where: { id: userId } });
    }
  });

  const makePost = (platforms: ("THREADS" | "FACEBOOK_PROFILE")[]) =>
    createPost(userId, {
      caption: "Engine test", hashtags: [], contentType: "TEXT", mediaIds: [],
      platforms: platforms.map((p) => ({ platform: p, enabled: true, accountId: p === "THREADS" ? accountId : null, caption: "Engine test", hashtags: [], settings: {} })),
    } as never);
  const targetsOf = (postId: string) => db.postPlatform.findMany({ where: { postId }, orderBy: { platform: "asc" } });
  const runFor = async () => { for (let i = 0; i < 3; i++) await runDueJobs({ maxJobs: 50, timeBudgetMs: 15000 }); };

  it("publishes through the adapter and records the real platform id; never re-publishes", async () => {
    behaviour = async () => ({ kind: "published", externalId: "th_123", url: "https://threads.net/p/1" });
    const post = await makePost(["THREADS", "FACEBOOK_PROFILE"]);
    await schedulePost(userId, post.id, null);
    await runFor();
    const [fb, th] = await targetsOf(post.id);
    expect(th).toMatchObject({ status: "PUBLISHED", externalPostId: "th_123", publishedUrl: "https://threads.net/p/1" });
    expect(fb.status).toBe("REQUIRES_MANUAL_ACTION"); // Facebook personal profile: manual task, not a fake success
    expect(fb.externalPostId).toBeNull();

    const before = publishCalls;
    await schedulePost(userId, post.id, null); // scheduling again must not publish twice
    await runFor();
    expect(publishCalls).toBe(before);
    expect((await targetsOf(post.id))[1].status).toBe("PUBLISHED");
  });

  it("rate limits are retried later with backoff", async () => {
    behaviour = async () => { throw new PublishError("Rate limited", { retryable: true, rateLimited: true, retryAfterSec: 600 }); };
    const post = await makePost(["THREADS"]);
    await schedulePost(userId, post.id, null);
    await runFor();
    const [th] = await targetsOf(post.id);
    expect(th.status).toBe("QUEUED");
    const retry = await db.scheduledJob.findFirst({ where: { postPlatformId: th.id, status: "PENDING", type: "PUBLISH" } });
    expect(retry!.runAt.getTime()).toBeGreaterThan(Date.now() + 500_000);
  });

  it("permanent errors fail the target and notify the user – no success is reported", async () => {
    behaviour = async () => { throw new PublishError("Invalid media", { retryable: false }); };
    const post = await makePost(["THREADS"]);
    await schedulePost(userId, post.id, null);
    await runFor();
    const [th] = await targetsOf(post.id);
    expect(th).toMatchObject({ status: "FAILED", externalPostId: null });
    expect(th.errorMessage).toContain("Invalid media");
    const n = await db.notification.findFirst({ where: { userId, type: "failed" } });
    expect(n).not.toBeNull();
    expect((await db.post.findUniqueOrThrow({ where: { id: post.id } })).status).toBe("FAILED");
  });

  it("an expired token marks the account EXPIRED", async () => {
    behaviour = async () => { throw new PublishError("Token expired", { authExpired: true }); };
    const post = await makePost(["THREADS"]);
    await schedulePost(userId, post.id, null);
    await runFor();
    expect((await db.socialAccount.findUniqueOrThrow({ where: { id: accountId } })).status).toBe("EXPIRED");
    await db.socialAccount.update({ where: { id: accountId }, data: { status: "CONNECTED" } });
  });

  it("concurrent workers never claim the same job", async () => {
    const post = await makePost(["THREADS"]);
    const [th] = await targetsOf(post.id);
    await db.postPlatform.update({ where: { id: th.id }, data: { status: "QUEUED" } });
    const jobs = await Promise.all(Array.from({ length: 6 }, (_, i) => db.scheduledJob.create({ data: { type: "ANALYTICS_SYNC", postPlatformId: th.id, refId: `lock-${i}`, runAt: new Date(Date.now() - 1000) } })));
    const [a, b, c] = await Promise.all([claimJobs(3, "w1"), claimJobs(3, "w2"), claimJobs(3, "w3")]);
    const ids = [...a, ...b, ...c].map((j) => j.id).filter((id) => jobs.some((j) => j.id === id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(6);
  });

  it("deduplicates pending jobs for the same target", async () => {
    const post = await makePost(["THREADS"]);
    const [th] = await targetsOf(post.id);
    const j1 = await enqueueJob("PUBLISH", { postPlatformId: th.id, runAt: new Date(Date.now() + 3600_000) });
    const j2 = await enqueueJob("PUBLISH", { postPlatformId: th.id, runAt: new Date(Date.now() + 7200_000) });
    expect(j2.id).toBe(j1.id);
  });

  it("repurposed drafts cannot be scheduled before approval", async () => {
    const post = await makePost(["THREADS"]);
    await db.post.update({ where: { id: post.id }, data: { needsApproval: true } });
    await expect(schedulePost(userId, post.id, null)).rejects.toThrow(/approved/);
  });
});
