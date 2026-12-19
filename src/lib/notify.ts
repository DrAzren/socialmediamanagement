import { db } from "./db";
import type { LogLevel, Platform } from "@/generated/prisma/client";

export async function notify(userId: string, n: { type: string; title: string; body?: string; link?: string }) {
  await db.notification.create({ data: { userId, ...n } });
}

export async function plog(args: {
  postId?: string | null;
  postPlatformId?: string | null;
  platform?: Platform | null;
  level?: LogLevel;
  event: string;
  message: string;
  data?: unknown;
}) {
  await db.publishingLog.create({
    data: {
      postId: args.postId ?? undefined,
      postPlatformId: args.postPlatformId ?? undefined,
      platform: args.platform ?? undefined,
      level: args.level ?? "INFO",
      event: args.event,
      message: args.message.slice(0, 4000),
      data: args.data === undefined ? undefined : JSON.parse(JSON.stringify(args.data, (_k, v) => (typeof v === "bigint" ? String(v) : v))),
    },
  });
}
