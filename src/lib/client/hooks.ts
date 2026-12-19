"use client";
import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "./api";

export type Me = { id: string; email: string; name: string | null; unread: number; settings: { reducedMotion: boolean; brandName: string | null; brandHandle: string | null; defaultPlatforms: string[]; defaultTone: string; defaultLanguage: string } | null };
export type Integrations = {
  status: Record<"facebook" | "instagram" | "threads" | "youtube" | "tiktok" | "anthropic" | "higgsfield" | "higgsfieldWebhook" | "storage" | "publicUrlReachable" | "cron", boolean> & { storageDriver: string };
  ffmpeg: boolean;
  appUrl: string;
  aiModel: string;
  redirectUris: Record<string, string>;
  webhookUrl: string;
  cronUrl: string;
};

export const useMe = () => useQuery({ queryKey: ["me"], queryFn: () => api<Me>("/api/auth/me"), staleTime: 60_000 });
export const useIntegrations = () => useQuery({ queryKey: ["integrations"], queryFn: () => api<Integrations>("/api/integrations"), staleTime: 5 * 60_000 });

/** True after the first client render – use to gate data that may already be cached when a Suspense subtree hydrates. */
const noopSubscribe = () => () => {};
export function useMounted() {
  return React.useSyncExternalStore(noopSubscribe, () => true, () => false);
}
