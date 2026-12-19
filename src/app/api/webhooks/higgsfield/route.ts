import type { NextRequest } from "next/server";
import { Webhook } from "standardwebhooks";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { pollGeneration } from "@/lib/higgsfield/service";

/** Higgsfield webhook (Standard Webhooks signature). Duplicate deliveries are harmless. */
export async function POST(req: NextRequest) {
  if (!env.higgsfieldWebhookSecret) return new Response("Webhook secret not configured", { status: 503 });
  const raw = await req.text();
  let payload: { request_id?: string; status?: string; error?: string; payload?: unknown };
  try {
    const wh = new Webhook(env.higgsfieldWebhookSecret.replace(/^whsec_/, ""));
    payload = wh.verify(raw, {
      "webhook-id": req.headers.get("webhook-id") ?? "",
      "webhook-timestamp": req.headers.get("webhook-timestamp") ?? "",
      "webhook-signature": req.headers.get("webhook-signature") ?? "",
    }) as typeof payload;
  } catch {
    return new Response("Invalid signature", { status: 401 });
  }
  if (!payload.request_id) return new Response("ok");
  const gen = await db.higgsfieldGeneration.findUnique({ where: { requestId: payload.request_id } });
  if (!gen) return new Response("ok");
  try {
    await pollGeneration(gen.id, { status: payload.status ?? "", error: payload.error, payload: payload.payload as never });
  } catch (err) {
    console.error("[higgsfield webhook]", err);
    return new Response("retry", { status: 500 });
  }
  return new Response("ok");
}

export const maxDuration = 120;
