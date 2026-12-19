"use client";
import * as React from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Frame, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/client/api";
import type { Asset } from "@/lib/client/types";
import { PLATFORM_META, type PlatformId } from "@/lib/platforms/meta";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { Dropzone } from "@/components/media/dropzone";
import { cn } from "@/lib/client/cn";

type Thumb = { id: string; template: string; width: number; height: number; asset: Asset };

export function ThumbnailPicker({ open, onOpenChange, platform, onPick }: { open: boolean; onOpenChange: (o: boolean) => void; platform: PlatformId; onPick: (t: { id: string; url: string }) => void }) {
  const qc = useQueryClient();
  const [busy, setBusy] = React.useState(false);
  const { data, isLoading } = useQuery({ queryKey: ["thumbnails"], queryFn: () => api<{ items: Thumb[] }>("/api/thumbnails"), enabled: open });
  const fromUpload = async (assets: Asset[]) => {
    const a = assets[0];
    if (!a) return;
    setBusy(true);
    try {
      const t = await api<Thumb>("/api/thumbnails", { body: { assetId: a.id, template: "custom", width: a.width ?? 1280, height: a.height ?? 720 } });
      qc.invalidateQueries({ queryKey: ["thumbnails"] });
      onPick({ id: t.id, url: t.asset.url });
      onOpenChange(false);
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  const recommended = platform === "YOUTUBE" ? "16:9, 1280×720, JPG/PNG under 2 MB" : "9:16 or 4:5 JPG";
  return (
    <Dialog open={open} onOpenChange={onOpenChange} size="lg" title={`${PLATFORM_META[platform].name} thumbnail`} description={`Recommended: ${recommended}. Design one in Thumbnail Studio or upload an image.`}
      footer={<Button asChild variant="secondary"><Link href="/thumbnails"><Frame /> Open Thumbnail Studio</Link></Button>}>
      <Dropzone compact multiple={false} accept="image/jpeg,image/png" category="THUMBNAILS" label={busy ? "Saving…" : "Upload a thumbnail image"} onUploaded={fromUpload} />
      {busy && <Loader2 className="mx-auto mt-3 size-4 animate-spin" />}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {isLoading && Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="aspect-video" />)}
        {data?.items.map((t) => (
          <button key={t.id} type="button" onClick={() => { onPick({ id: t.id, url: t.asset.url }); onOpenChange(false); }} className={cn("group overflow-hidden rounded-xl bg-surface-3 text-left ring-1 ring-border transition hover:ring-violet-400 ring-focus")}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={t.asset.url} alt="" className="aspect-video w-full object-cover" />
            <div className="px-2 py-1.5 text-[11px] text-muted">{t.template} · {t.width}×{t.height}</div>
          </button>
        ))}
      </div>
      {data && !data.items.length && <div className="py-6 text-center text-sm text-muted">No thumbnails yet.</div>}
    </Dialog>
  );
}
