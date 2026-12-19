import os from "node:os";
import { db } from "../db";
import { notify, plog } from "../notify";
import { storage } from "../storage";
import { adapterFor, PublishError, type PublishContext, type PublishResult } from "../platforms/adapters";
import { composeText } from "../platforms/format";
import { PLATFORM_META, type PlatformId } from "../platforms/meta";
import { validatePlatform, type Issue } from "../platforms/validate";
import { getAccessToken, markExpired } from "./tokens";
import type { JobType, PlatformStatus, Prisma, ScheduledJob } from "@/generated/prisma/client";
import { HttpError } from "../api";
import { syncPostPlatformMetrics } from "../analytics/sync";

const WORKER_ID = `${os.hostname()}:${process.pid}`;
const MAX_STATUS_CHECKS = 80;
const STALE_LOCK_MS = 15 * 60 * 1000;

type PostWithAll = Prisma.PostGetPayload<{ include: { media: { include: { asset: true } }; platforms: { include: { account: true; thumbnail: { include: { asset: true } } } } } }>;

const postInclude = {
  media: { include: { asset: true }, orderBy: { order: "asc" as const } },
  platforms: { include: { account: true, thumbnail: { include: { asset: true } } } },
};

export async function loadPost(postId: string, userId?: string): Promise<PostWithAll> {
  const post = await db.post.findFirst({ where: { id: postId, ...(userId ? { userId } : {}) }, include: postInclude });
  if (!post) throw new HttpError(404, "Post not found");
  return post;
}

/** Validate every enabled platform target of a post (server-side; mirrors the composer). */
export function validatePost(post: PostWithAll): Record<string, Issue[]> {
  const out: Record<string, Issue[]> = {};
  const media = post.media.map((m) => ({
    type: m.asset.type,
    mimeType: m.asset.mimeType,
    sizeBytes: m.asset.sizeBytes,
    width: m.asset.width,
    height: m.asset.height,
    durationSec: m.asset.durationSec,
    name: m.asset.name,
  }));
  for (const pp of post.platforms.filter((p) => p.enabled)) {
    out[pp.platform] = validatePlatform({
      platform: pp.platform as PlatformId,
      contentType: post.contentType,
      media,
      caption: pp.caption,
      hashtags: pp.hashtags,
      cta: post.cta,
      title: pp.title ?? post.title,
      description: pp.description,
      firstComment: pp.firstComment,
      settings: (pp.settings ?? {}) as Record<string, unknown>,
      hasThumbnail: Boolean(pp.thumbnailId),
    });
  }
  return out;
}

export async function enqueueJob(type: JobType, args: { postPlatformId?: string; refId?: string; runAt: Date; payload?: object; maxAttempts?: number }) {
  // Never keep two pending jobs of the same kind for the same target.
  const existing = await db.scheduledJob.findFirst({
    where: { type, status: { in: ["PENDING", "RUNNING"] }, postPlatformId: args.postPlatformId ?? null, refId: args.refId ?? null },
  });
  if (existing) {
    if (existing.status === "PENDING") return db.scheduledJob.update({ where: { id: existing.id }, data: { runAt: args.runAt, payload: args.payload } });
    return existing;
  }
  return db.scheduledJob.create({
    data: { type, postPlatformId: args.postPlatformId, refId: args.refId, runAt: args.runAt, payload: args.payload, maxAttempts: args.maxAttempts ?? 3 },
  });
}

/** Schedule (or publish now when `when` is null) every enabled platform target. */
export async function schedulePost(userId: string, postId: string, when: Date | null) {
  const post = await loadPost(postId, userId);
  if (post.needsApproval && !post.approvedAt) throw new HttpError(400, "This repurposed variation must be reviewed and approved before scheduling.");
  const targets = post.platforms.filter((p) => p.enabled);
  if (!targets.length) throw new HttpError(400, "Select at least one platform.");
  const issues = validatePost(post);
  const blocking = Object.entries(issues).filter(([, list]) => list.some((i) => i.level === "error"));
  if (blocking.length) throw new HttpError(400, "Fix the validation errors before scheduling.", issues);
  const runAt = when ?? new Date();
  if (when && when.getTime() < Date.now() - 60_000) throw new HttpError(400, "Scheduled time is in the past.");

  for (const pp of targets) {
    if (pp.status === "PUBLISHED" || pp.status === "PUBLISHING" || pp.status === "PROCESSING") continue; // never re-publish
    await db.postPlatform.update({
      where: { id: pp.id },
      data: { status: when ? "SCHEDULED" : "QUEUED", errorMessage: null, attempts: 0, manualInstructions: null, state: undefined },
    });
    await enqueueJob("PUBLISH", { postPlatformId: pp.id, runAt });
  }
  // Disabled targets keep no pending jobs
  for (const pp of post.platforms.filter((p) => !p.enabled)) await cancelJobs(pp.id);
  await db.post.update({ where: { id: postId }, data: { scheduledAt: runAt, status: when ? "SCHEDULED" : "PUBLISHING" } });
  await plog({ postId, event: when ? "scheduled" : "publish_now", message: when ? `Scheduled for ${runAt.toISOString()}` : "Queued for immediate publishing" });
  await recomputePostStatus(postId);
  return { runAt, issues };
}

export async function cancelJobs(postPlatformId: string) {
  await db.scheduledJob.updateMany({ where: { postPlatformId, status: "PENDING" }, data: { status: "CANCELLED", completedAt: new Date() } });
}

export async function unschedulePost(userId: string, postId: string) {
  const post = await loadPost(postId, userId);
  for (const pp of post.platforms) {
    if (pp.status === "SCHEDULED" || pp.status === "QUEUED") {
      await cancelJobs(pp.id);
      await db.postPlatform.update({ where: { id: pp.id }, data: { status: "DRAFT" } });
    }
  }
  await db.post.update({ where: { id: postId }, data: { scheduledAt: null } });
  await plog({ postId, event: "unscheduled", message: "Moved back to drafts" });
  await recomputePostStatus(postId);
}

export async function retryPostPlatform(userId: string, postPlatformId: string) {
  const pp = await db.postPlatform.findFirst({ where: { id: postPlatformId, post: { userId } } });
  if (!pp) throw new HttpError(404, "Not found");
  if (pp.status !== "FAILED" && pp.status !== "REQUIRES_MANUAL_ACTION") throw new HttpError(400, `Cannot retry a target in status ${pp.status}.`);
  if (pp.externalPostId && pp.status !== "REQUIRES_MANUAL_ACTION") throw new HttpError(400, "This target already has a platform post id – it was published. Check the platform before retrying.");
  await db.postPlatform.update({ where: { id: pp.id }, data: { status: "QUEUED", errorMessage: null, attempts: 0, state: {}, manualInstructions: null } });
  await enqueueJob("PUBLISH", { postPlatformId: pp.id, runAt: new Date() });
  await plog({ postId: pp.postId, postPlatformId: pp.id, platform: pp.platform, event: "retry", message: "Manual retry requested" });
  await recomputePostStatus(pp.postId);
}

export async function markManualComplete(userId: string, postPlatformId: string, url?: string | null) {
  const pp = await db.postPlatform.findFirst({ where: { id: postPlatformId, post: { userId } } });
  if (!pp) throw new HttpError(404, "Not found");
  if (pp.status !== "REQUIRES_MANUAL_ACTION") throw new HttpError(400, "Only manual tasks can be marked as published.");
  await db.postPlatform.update({
    where: { id: pp.id },
    data: { status: "PUBLISHED", publishedUrl: url || null, manualCompletedAt: new Date(), publishedAt: new Date(), errorMessage: null },
  });
  await plog({ postId: pp.postId, postPlatformId: pp.id, platform: pp.platform, event: "manual_completed", message: `Marked as published manually${url ? `: ${url}` : ""}` });
  await recomputePostStatus(pp.postId);
}

/** Derive the post-level status from its platform targets. */
export async function recomputePostStatus(postId: string) {
  const post = await db.post.findUnique({ where: { id: postId }, include: { platforms: true } });
  if (!post) return;
  const st = post.platforms.filter((p) => p.enabled).map((p) => p.status);
  let status: PostWithAll["status"] = "DRAFT";
  if (!st.length) status = "DRAFT";
  else if (st.some((s) => s === "PUBLISHING" || s === "PROCESSING" || s === "QUEUED")) status = "PUBLISHING";
  else if (st.every((s) => s === "PUBLISHED")) status = "PUBLISHED";
  else if (st.some((s) => s === "REQUIRES_MANUAL_ACTION")) status = "REQUIRES_MANUAL_ACTION";
  else if (st.some((s) => s === "PUBLISHED") && st.some((s) => s === "FAILED")) status = "PARTIALLY_PUBLISHED";
  else if (st.some((s) => s === "FAILED")) status = "FAILED";
  else if (st.some((s) => s === "SCHEDULED")) status = "SCHEDULED";
  else if (st.some((s) => s === "PUBLISHED")) status = "PARTIALLY_PUBLISHED";
  const publishedAt = status === "PUBLISHED" ? (post.publishedAt ?? new Date()) : post.publishedAt;
  await db.post.update({ where: { id: postId }, data: { status, publishedAt } });
}

// ───────────────────────── worker side ─────────────────────────

/** Atomically claim due jobs. FOR UPDATE SKIP LOCKED makes concurrent workers safe. */
export async function claimJobs(limit = 5, workerId = WORKER_ID): Promise<ScheduledJob[]> {
  return db.$queryRaw<ScheduledJob[]>`
    UPDATE "ScheduledJob" SET "status" = 'RUNNING', "lockedAt" = now(), "lockedBy" = ${workerId}, "attempts" = "attempts" + 1, "updatedAt" = now()
    WHERE "id" IN (
      SELECT "id" FROM "ScheduledJob"
      WHERE "status" = 'PENDING' AND "runAt" <= now()
      ORDER BY "runAt" ASC
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING *`;
}

/** Recover jobs whose worker died. PUBLISH jobs are NOT blindly retried, to avoid duplicate posts. */
export async function recoverStaleJobs() {
  const stale = await db.scheduledJob.findMany({ where: { status: "RUNNING", lockedAt: { lt: new Date(Date.now() - STALE_LOCK_MS) } } });
  for (const job of stale) {
    if (job.type === "PUBLISH" && job.postPlatformId) {
      const pp = await db.postPlatform.findUnique({ where: { id: job.postPlatformId } });
      const state = (pp?.state ?? {}) as Record<string, unknown>;
      if (pp && pp.status === "PUBLISHING" && Object.keys(state).length) {
        // An upload id exists – resume by polling the platform instead of re-uploading.
        await db.scheduledJob.update({ where: { id: job.id }, data: { status: "FAILED", lastError: "Worker interrupted – resumed via status check", completedAt: new Date() } });
        await db.postPlatform.update({ where: { id: pp.id }, data: { status: "PROCESSING" } });
        await enqueueJob("STATUS_CHECK", { postPlatformId: pp.id, runAt: new Date(), maxAttempts: MAX_STATUS_CHECKS });
      } else if (pp && pp.status === "PUBLISHING") {
        await db.scheduledJob.update({ where: { id: job.id }, data: { status: "FAILED", lastError: "Worker interrupted", completedAt: new Date() } });
        await failTarget(pp.id, "Publishing was interrupted. Check the platform to confirm whether the post went live before retrying (prevents duplicates).", false);
      } else {
        await db.scheduledJob.update({ where: { id: job.id }, data: { status: "FAILED", lastError: "Worker interrupted", completedAt: new Date() } });
      }
    } else {
      await db.scheduledJob.update({ where: { id: job.id }, data: { status: "PENDING", lockedAt: null, lockedBy: null } });
    }
  }
  return stale.length;
}

export async function runDueJobs(opts: { maxJobs?: number; timeBudgetMs?: number } = {}) {
  const started = Date.now();
  const budget = opts.timeBudgetMs ?? 50_000;
  let processed = 0;
  await recoverStaleJobs();
  while (processed < (opts.maxJobs ?? 25) && Date.now() - started < budget) {
    const jobs = await claimJobs(Math.min(5, (opts.maxJobs ?? 25) - processed));
    if (!jobs.length) break;
    await Promise.all(jobs.map((j) => processJob(j)));
    processed += jobs.length;
  }
  return { processed };
}

export async function processJob(job: ScheduledJob) {
  try {
    switch (job.type) {
      case "PUBLISH":
        await runPublish(job);
        break;
      case "STATUS_CHECK":
        await runStatusCheck(job);
        break;
      case "ANALYTICS_SYNC":
        if (job.postPlatformId) await syncPostPlatformMetrics(job.postPlatformId);
        break;
      case "HIGGSFIELD_POLL": {
        const { pollGeneration } = await import("../higgsfield/service");
        if (job.refId) await pollGeneration(job.refId);
        break;
      }
      case "TOKEN_REFRESH": {
        const { refreshExpiringTokens } = await import("./tokens");
        await refreshExpiringTokens();
        break;
      }
    }
    const fresh = await db.scheduledJob.findUnique({ where: { id: job.id } });
    if (fresh?.status === "RUNNING") await db.scheduledJob.update({ where: { id: job.id }, data: { status: "SUCCEEDED", completedAt: new Date(), lockedAt: null } });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[job ${job.id} ${job.type}]`, message);
    await db.scheduledJob.update({ where: { id: job.id }, data: { status: "FAILED", lastError: message.slice(0, 2000), completedAt: new Date() } });
  }
}

async function buildContext(ppId: string): Promise<{ ctx: PublishContext | null; pp: Awaited<ReturnType<typeof loadTarget>>; reason?: string }> {
  const pp = await loadTarget(ppId);
  const platform = pp.platform as PlatformId;
  const meta = PLATFORM_META[platform];
  const adapter = adapterFor(platform);
  if (meta.publishing === "api") {
    if (!adapter.isConfigured()) return { ctx: null, pp, reason: `${meta.name} API credentials are not configured (Settings → Integrations). Publish manually or add credentials.` };
    if (!pp.account) return { ctx: null, pp, reason: `No ${meta.name} account is connected. Connect one in Social Accounts, or publish manually.` };
    if (pp.account.status === "DISCONNECTED") return { ctx: null, pp, reason: `The ${meta.name} account was disconnected.` };
  }
  const accessToken = meta.publishing === "api" && pp.account ? await getAccessToken(pp.account.id) : "";
  const s = storage();
  const ctx: PublishContext = {
    postPlatformId: pp.id,
    platform,
    account: pp.account
      ? { id: pp.account.id, externalId: pp.account.externalId, accountType: pp.account.accountType, metadata: { ...((pp.account.metadata as object) ?? {}), username: pp.account.username } }
      : { id: "", externalId: "" },
    accessToken,
    contentType: pp.post.contentType,
    text: composeText(platform, { caption: pp.caption, hashtags: pp.hashtags, cta: pp.post.cta, description: pp.description }),
    title: pp.title ?? pp.post.title,
    description: pp.description,
    hashtags: pp.hashtags,
    firstComment: pp.firstComment ?? pp.post.firstComment,
    location: pp.post.location,
    settings: (pp.settings ?? {}) as Record<string, unknown>,
    media: pp.post.media.map(({ asset }) => ({
      id: asset.id,
      type: asset.type,
      mimeType: asset.mimeType,
      sizeBytes: asset.sizeBytes,
      width: asset.width,
      height: asset.height,
      durationSec: asset.durationSec,
      storageKey: asset.storageKey,
      publicUrl: () => s.publicUrl(asset.storageKey),
      readRange: (start, end) => s.readRange(asset.storageKey, start, end),
    })),
    thumbnail: pp.thumbnail
      ? {
          mimeType: pp.thumbnail.asset.mimeType,
          get: () => s.get(pp.thumbnail!.asset.storageKey),
          publicUrl: () => s.publicUrl(pp.thumbnail!.asset.storageKey),
        }
      : null,
    state: (pp.state ?? {}) as Record<string, unknown>,
    saveState: async (state) => {
      await db.postPlatform.update({ where: { id: pp.id }, data: { state: state as object } });
    },
    log: (message, data) => plog({ postId: pp.postId, postPlatformId: pp.id, platform: pp.platform, event: "adapter", message, data }),
  };
  return { ctx, pp };
}

function loadTarget(ppId: string) {
  return db.postPlatform.findUniqueOrThrow({
    where: { id: ppId },
    include: { account: true, thumbnail: { include: { asset: true } }, post: { include: { media: { include: { asset: true }, orderBy: { order: "asc" } } } } },
  });
}

async function runPublish(job: ScheduledJob) {
  if (!job.postPlatformId) return;
  // Duplicate-publishing guard: only one worker can move a target into PUBLISHING.
  const claimed = await db.postPlatform.updateMany({
    where: { id: job.postPlatformId, status: { in: ["SCHEDULED", "QUEUED"] }, externalPostId: null, enabled: true },
    data: { status: "PUBLISHING", lastAttemptAt: new Date(), attempts: { increment: 1 } },
  });
  if (claimed.count === 0) {
    await db.scheduledJob.update({ where: { id: job.id }, data: { status: "CANCELLED", lastError: "Target no longer awaiting publication – skipped", completedAt: new Date() } });
    return;
  }
  const target = await db.postPlatform.findUniqueOrThrow({ where: { id: job.postPlatformId } });
  await recomputePostStatus(target.postId);
  await plog({ postId: target.postId, postPlatformId: target.id, platform: target.platform, event: "publishing", message: `Publishing to ${PLATFORM_META[target.platform as PlatformId].name} (attempt ${target.attempts})` });

  try {
    const { ctx, pp, reason } = await buildContext(target.id);
    if (!ctx) {
      await toManual(pp.id, `${reason}\n\nManual steps: download the media, copy the caption, post it on ${PLATFORM_META[pp.platform as PlatformId].name}, then mark this task as published.`);
      return;
    }
    // If a previous attempt already created a container / upload, poll instead of uploading again.
    const inFlight = ["containerId", "videoId", "publishId"].some((k) => ctx.state[k]);
    const adapter = adapterFor(ctx.platform);
    const result = inFlight && adapter.checkStatus ? await adapter.checkStatus(ctx) : await adapter.publish(ctx);
    await applyResult(pp.id, result);
  } catch (err) {
    await handleError(job, target.id, err);
  }
}

async function runStatusCheck(job: ScheduledJob) {
  if (!job.postPlatformId) return;
  const pp = await db.postPlatform.findUnique({ where: { id: job.postPlatformId } });
  if (!pp || pp.status !== "PROCESSING") return;
  const checks = Number(((job.payload ?? {}) as { checks?: number }).checks ?? 0);
  try {
    const { ctx } = await buildContext(pp.id);
    const adapter = adapterFor(pp.platform as PlatformId);
    if (!ctx || !adapter.checkStatus) throw new PublishError("Status check unavailable");
    const result = await adapter.checkStatus(ctx);
    if (result.kind === "processing" && checks >= MAX_STATUS_CHECKS) {
      await toManual(pp.id, "The platform accepted the upload but has not confirmed publication after a long wait. Open the platform to verify the post, then mark it as published or retry.");
      return;
    }
    await applyResult(pp.id, result, checks + 1);
  } catch (err) {
    await handleError(job, pp.id, err, true);
  }
}

async function applyResult(ppId: string, result: PublishResult, checks = 0) {
  const pp = await db.postPlatform.findUniqueOrThrow({ where: { id: ppId }, include: { post: true } });
  const name = PLATFORM_META[pp.platform as PlatformId].name;
  if (result.kind === "published") {
    await db.postPlatform.update({
      where: { id: ppId },
      data: {
        status: "PUBLISHED",
        externalPostId: result.externalId,
        publishedUrl: result.url ?? null,
        publishedAt: new Date(),
        platformResponse: safeJson(result.raw),
        warnings: result.warnings ?? [],
        errorMessage: null,
      },
    });
    await plog({ postId: pp.postId, postPlatformId: ppId, platform: pp.platform, event: "published", message: `Published on ${name}${result.url ? ` – ${result.url}` : ""}`, data: { externalId: result.externalId, warnings: result.warnings } });
    for (const w of result.warnings ?? []) await plog({ postId: pp.postId, postPlatformId: ppId, platform: pp.platform, level: "WARN", event: "warning", message: w });
    await enqueueJob("ANALYTICS_SYNC", { postPlatformId: ppId, runAt: new Date(Date.now() + 60 * 60 * 1000) });
  } else if (result.kind === "processing") {
    await db.postPlatform.update({ where: { id: ppId }, data: { status: "PROCESSING", state: result.state as object, platformResponse: safeJson(result.raw) } });
    if (checks === 0) await plog({ postId: pp.postId, postPlatformId: ppId, platform: pp.platform, event: "processing", message: result.message ?? `${name} is processing` });
    await db.scheduledJob.create({
      data: { type: "STATUS_CHECK", postPlatformId: ppId, runAt: new Date(Date.now() + result.checkAfterSec * 1000), payload: { checks }, maxAttempts: 1 },
    });
  } else {
    await toManual(ppId, result.instructions, result.externalId, result.raw);
  }
  await recomputePostStatus(pp.postId);
}

async function toManual(ppId: string, instructions: string, externalId?: string, raw?: unknown) {
  const pp = await db.postPlatform.update({
    where: { id: ppId },
    data: { status: "REQUIRES_MANUAL_ACTION", manualInstructions: instructions, externalPostId: externalId ?? undefined, platformResponse: safeJson(raw) },
    include: { post: true },
  });
  const name = PLATFORM_META[pp.platform as PlatformId].name;
  await plog({ postId: pp.postId, postPlatformId: ppId, platform: pp.platform, level: "WARN", event: "manual_required", message: `Manual action required on ${name}` });
  await notify(pp.post.userId, { type: "manual", title: `Manual action needed: ${name}`, body: instructions.split("\n")[0], link: `/posts/${pp.postId}` });
  await recomputePostStatus(pp.postId);
}

async function failTarget(ppId: string, message: string, notifyUser = true, raw?: unknown) {
  const pp = await db.postPlatform.update({ where: { id: ppId }, data: { status: "FAILED", errorMessage: message.slice(0, 2000), platformResponse: safeJson(raw) }, include: { post: true } });
  await plog({ postId: pp.postId, postPlatformId: ppId, platform: pp.platform, level: "ERROR", event: "failed", message, data: raw });
  if (notifyUser) {
    await notify(pp.post.userId, { type: "failed", title: `Publishing failed: ${PLATFORM_META[pp.platform as PlatformId].name}`, body: message.slice(0, 300), link: `/posts/${pp.postId}` });
  }
  await recomputePostStatus(pp.postId);
}

async function handleError(job: ScheduledJob, ppId: string, err: unknown, isStatusCheck = false) {
  const pe = err instanceof PublishError ? err : new PublishError(err instanceof Error ? err.message : String(err), { retryable: false });
  const pp = await db.postPlatform.findUniqueOrThrow({ where: { id: ppId }, include: { post: true } });
  if (pe.authExpired && pp.accountId) {
    await markExpired(pp.accountId, pe.message);
    await failTarget(ppId, `${pe.message}`, true, pe.raw);
    return;
  }
  const attempts = isStatusCheck ? 0 : pp.attempts;
  if (pe.retryable && (isStatusCheck || attempts < job.maxAttempts)) {
    const backoff = pe.retryAfterSec ?? Math.min(3600, 60 * 4 ** Math.max(0, attempts - 1));
    if (isStatusCheck) {
      await db.scheduledJob.create({ data: { type: "STATUS_CHECK", postPlatformId: ppId, runAt: new Date(Date.now() + backoff * 1000), payload: job.payload ?? {}, maxAttempts: 1 } });
    } else {
      // Only retry from scratch when nothing was created on the platform yet.
      await db.postPlatform.update({ where: { id: ppId }, data: { status: "QUEUED" as PlatformStatus, errorMessage: `Attempt ${attempts} failed: ${pe.message}. Retrying in ${Math.round(backoff / 60)} min.` } });
      await db.scheduledJob.create({ data: { type: "PUBLISH", postPlatformId: ppId, runAt: new Date(Date.now() + backoff * 1000), maxAttempts: job.maxAttempts } });
    }
    await plog({ postId: pp.postId, postPlatformId: ppId, platform: pp.platform, level: "WARN", event: pe.rateLimited ? "rate_limited" : "retry_scheduled", message: `${pe.message} – retry in ${backoff}s`, data: pe.raw });
    await recomputePostStatus(pp.postId);
    return;
  }
  await failTarget(ppId, pe.message, true, pe.raw);
}

function safeJson(raw: unknown): Prisma.InputJsonValue | undefined {
  if (raw === undefined || raw === null) return undefined;
  try {
    return JSON.parse(JSON.stringify(raw)) as Prisma.InputJsonValue;
  } catch {
    return undefined;
  }
}
