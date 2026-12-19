import { z } from "zod";
import { db } from "./db";
import { HttpError } from "./api";
import { serializeAsset } from "./media/service";
import type { Prisma } from "@/generated/prisma/client";
import { plog } from "./notify";
import { recomputePostStatus } from "./publishing/engine";

const platformEnum = z.enum(["FACEBOOK_PROFILE", "FACEBOOK_PAGE", "INSTAGRAM", "THREADS", "YOUTUBE", "TIKTOK"]);

export const postInputSchema = z.object({
  title: z.string().max(300).nullish(),
  caption: z.string().max(70000).default(""),
  description: z.string().max(10000).nullish(),
  hashtags: z.array(z.string().max(100)).max(60).default([]),
  cta: z.string().max(500).nullish(),
  location: z.string().max(200).nullish(),
  firstComment: z.string().max(2200).nullish(),
  contentType: z.enum(["TEXT", "IMAGE", "CAROUSEL", "VIDEO", "SHORT_VIDEO"]).default("IMAGE"),
  mediaIds: z.array(z.string()).max(20).default([]),
  platforms: z
    .array(
      z.object({
        platform: platformEnum,
        enabled: z.boolean().default(true),
        accountId: z.string().nullish(),
        title: z.string().max(300).nullish(),
        caption: z.string().max(70000).default(""),
        description: z.string().max(10000).nullish(),
        hashtags: z.array(z.string().max(100)).max(60).default([]),
        firstComment: z.string().max(2200).nullish(),
        settings: z.record(z.string(), z.unknown()).default({}),
        thumbnailId: z.string().nullish(),
      }),
    )
    .max(6)
    .default([]),
});
export type PostInput = z.infer<typeof postInputSchema>;

export const postInclude = {
  media: { include: { asset: true }, orderBy: { order: "asc" } },
  platforms: { include: { account: true, thumbnail: { include: { asset: true } } }, orderBy: { platform: "asc" } },
} satisfies Prisma.PostInclude;

type PostFull = Prisma.PostGetPayload<{ include: typeof postInclude }>;

const LOCKED = new Set(["PUBLISHED", "PUBLISHING", "PROCESSING"]);

export function serializePost(p: PostFull) {
  return {
    id: p.id,
    title: p.title,
    caption: p.caption,
    description: p.description,
    hashtags: p.hashtags,
    cta: p.cta,
    location: p.location,
    firstComment: p.firstComment,
    contentType: p.contentType,
    status: p.status,
    scheduledAt: p.scheduledAt?.toISOString() ?? null,
    publishedAt: p.publishedAt?.toISOString() ?? null,
    needsApproval: p.needsApproval,
    approvedAt: p.approvedAt?.toISOString() ?? null,
    sourcePostId: p.sourcePostId,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
    media: p.media.map((m) => serializeAsset(m.asset)),
    platforms: p.platforms.map((pp) => ({
      id: pp.id,
      platform: pp.platform,
      enabled: pp.enabled,
      accountId: pp.accountId,
      account: pp.account ? { id: pp.account.id, name: pp.account.name, username: pp.account.username, avatarUrl: pp.account.avatarUrl, status: pp.account.status, accountType: pp.account.accountType } : null,
      title: pp.title,
      caption: pp.caption,
      description: pp.description,
      hashtags: pp.hashtags,
      firstComment: pp.firstComment,
      settings: (pp.settings ?? {}) as Record<string, unknown>,
      thumbnailId: pp.thumbnailId,
      thumbnailUrl: pp.thumbnail ? `/api/media/file/${pp.thumbnail.asset.storageKey}` : null,
      status: pp.status,
      externalPostId: pp.externalPostId,
      publishedUrl: pp.publishedUrl,
      errorMessage: pp.errorMessage,
      warnings: pp.warnings,
      attempts: pp.attempts,
      publishedAt: pp.publishedAt?.toISOString() ?? null,
      manualInstructions: pp.manualInstructions,
      manualCompletedAt: pp.manualCompletedAt?.toISOString() ?? null,
      locked: LOCKED.has(pp.status),
    })),
  };
}
export type SerializedPost = ReturnType<typeof serializePost>;

async function assertOwnership(userId: string, input: PostInput) {
  if (input.mediaIds.length) {
    const count = await db.mediaAsset.count({ where: { userId, id: { in: input.mediaIds } } });
    if (count !== new Set(input.mediaIds).size) throw new HttpError(400, "Some media were not found.");
  }
  const accountIds = input.platforms.map((p) => p.accountId).filter(Boolean) as string[];
  if (accountIds.length) {
    const accounts = await db.socialAccount.findMany({ where: { userId, id: { in: accountIds } } });
    for (const p of input.platforms) {
      if (p.accountId && !accounts.find((a) => a.id === p.accountId && a.platform === p.platform)) throw new HttpError(400, `Account does not belong to ${p.platform}.`);
    }
  }
  const thumbIds = input.platforms.map((p) => p.thumbnailId).filter(Boolean) as string[];
  if (thumbIds.length) {
    const count = await db.thumbnail.count({ where: { userId, id: { in: thumbIds } } });
    if (count !== new Set(thumbIds).size) throw new HttpError(400, "Thumbnail not found.");
  }
}

export async function createPost(userId: string, input: PostInput, extra: Partial<Prisma.PostUncheckedCreateInput> = {}) {
  await assertOwnership(userId, input);
  const post = await db.post.create({
    data: {
      userId,
      title: input.title ?? null,
      caption: input.caption,
      description: input.description ?? null,
      hashtags: input.hashtags,
      cta: input.cta ?? null,
      location: input.location ?? null,
      firstComment: input.firstComment ?? null,
      contentType: input.contentType,
      ...extra,
      media: { create: input.mediaIds.map((assetId, order) => ({ assetId, order })) },
      platforms: {
        create: input.platforms.map((p) => ({
          platform: p.platform,
          enabled: p.enabled,
          accountId: p.accountId ?? null,
          title: p.title ?? null,
          caption: p.caption,
          description: p.description ?? null,
          hashtags: p.hashtags,
          firstComment: p.firstComment ?? null,
          settings: p.settings as object,
          thumbnailId: p.thumbnailId ?? null,
        })),
      },
    },
    include: postInclude,
  });
  await plog({ postId: post.id, event: "created", message: "Post created" });
  return post;
}

export async function updatePost(userId: string, postId: string, input: PostInput) {
  const existing = await db.post.findFirst({ where: { id: postId, userId }, include: { platforms: true } });
  if (!existing) throw new HttpError(404, "Post not found");
  await assertOwnership(userId, input);
  const anyLocked = existing.platforms.some((p) => LOCKED.has(p.status));

  await db.$transaction(async (tx) => {
    await tx.post.update({
      where: { id: postId },
      data: {
        title: input.title ?? null,
        caption: input.caption,
        description: input.description ?? null,
        hashtags: input.hashtags,
        cta: input.cta ?? null,
        location: input.location ?? null,
        firstComment: input.firstComment ?? null,
        contentType: input.contentType,
      },
    });
    if (!anyLocked) {
      await tx.postMedia.deleteMany({ where: { postId } });
      if (input.mediaIds.length) await tx.postMedia.createMany({ data: input.mediaIds.map((assetId, order) => ({ postId, assetId, order })) });
    }
    const incoming = new Set(input.platforms.map((p) => p.platform));
    for (const old of existing.platforms) {
      if (!incoming.has(old.platform) && !LOCKED.has(old.status) && old.status !== "PUBLISHED") {
        await tx.scheduledJob.updateMany({ where: { postPlatformId: old.id, status: "PENDING" }, data: { status: "CANCELLED" } });
        await tx.postPlatform.delete({ where: { id: old.id } });
      }
    }
    for (const p of input.platforms) {
      const old = existing.platforms.find((x) => x.platform === p.platform);
      if (old && LOCKED.has(old.status)) continue; // published content is immutable here
      const data = {
        enabled: p.enabled,
        accountId: p.accountId ?? null,
        title: p.title ?? null,
        caption: p.caption,
        description: p.description ?? null,
        hashtags: p.hashtags,
        firstComment: p.firstComment ?? null,
        settings: p.settings as object,
        thumbnailId: p.thumbnailId ?? null,
      };
      if (old) {
        await tx.postPlatform.update({ where: { id: old.id }, data });
        if (!p.enabled) await tx.scheduledJob.updateMany({ where: { postPlatformId: old.id, status: "PENDING" }, data: { status: "CANCELLED" } });
      } else {
        // A new target added to an already scheduled post inherits the schedule.
        const status = existing.scheduledAt && existing.status === "SCHEDULED" ? "SCHEDULED" : "DRAFT";
        const created = await tx.postPlatform.create({ data: { ...data, postId, platform: p.platform, status } });
        if (status === "SCHEDULED") await tx.scheduledJob.create({ data: { type: "PUBLISH", postPlatformId: created.id, runAt: existing.scheduledAt! } });
      }
    }
  });
  await plog({ postId, event: "updated", message: "Post updated" });
  await recomputePostStatus(postId);
  return db.post.findUniqueOrThrow({ where: { id: postId }, include: postInclude });
}

export async function duplicatePost(userId: string, postId: string) {
  const p = await db.post.findFirst({ where: { id: postId, userId }, include: postInclude });
  if (!p) throw new HttpError(404, "Post not found");
  return createPost(userId, {
    title: p.title ? `${p.title} (copy)` : null,
    caption: p.caption,
    description: p.description,
    hashtags: p.hashtags,
    cta: p.cta,
    location: p.location,
    firstComment: p.firstComment,
    contentType: p.contentType,
    mediaIds: p.media.map((m) => m.assetId),
    platforms: p.platforms.map((pp) => ({
      platform: pp.platform,
      enabled: pp.enabled,
      accountId: pp.accountId,
      title: pp.title,
      caption: pp.caption,
      description: pp.description,
      hashtags: pp.hashtags,
      firstComment: pp.firstComment,
      settings: (pp.settings ?? {}) as Record<string, unknown>,
      thumbnailId: pp.thumbnailId,
    })),
  });
}
