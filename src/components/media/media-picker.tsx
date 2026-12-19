"use client";
import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Film, Search } from "lucide-react";
import { motion } from "framer-motion";
import { api } from "@/lib/client/api";
import type { Asset } from "@/lib/client/types";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SegTabs, Skeleton } from "@/components/ui/misc";
import { cn, fmtBytes } from "@/lib/client/cn";
import { fmtDur } from "@/lib/platforms/validate";
import { Dropzone } from "./dropzone";

export function MediaPicker({ open, onOpenChange, onPick, multiple = true, type: fixedType, title = "Media library" }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onPick: (assets: Asset[]) => void;
  multiple?: boolean;
  type?: "IMAGE" | "VIDEO";
  title?: string;
}) {
  const [q, setQ] = React.useState("");
  const [type, setType] = React.useState<"" | "IMAGE" | "VIDEO">(fixedType ?? "");
  const [selected, setSelected] = React.useState<Asset[]>([]);
  React.useEffect(() => { if (open) setSelected([]); }, [open]);
  const { data, refetch, isLoading } = useQuery({
    queryKey: ["media", "picker", q, type],
    queryFn: () => api<{ items: Asset[] }>(`/api/media?take=120${q ? `&q=${encodeURIComponent(q)}` : ""}${type ? `&type=${type}` : ""}`),
    enabled: open,
  });

  const toggle = (a: Asset) => {
    if (!multiple) { setSelected([a]); return; }
    setSelected((s) => (s.find((x) => x.id === a.id) ? s.filter((x) => x.id !== a.id) : [...s, a]));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={title} description="Select previously uploaded media or upload new files." size="xl"
      footer={<>
        <span className="mr-auto text-xs text-muted">{selected.length} selected</span>
        <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
        <Button variant="primary" disabled={!selected.length} onClick={() => { onPick(selected); onOpenChange(false); }}>Use {selected.length > 1 ? `${selected.length} files` : "selection"}</Button>
      </>}
    >
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or tag…" className="h-9 pl-9 text-sm" />
        </div>
        {!fixedType && <SegTabs layoutId="picker-type" value={type} onChange={setType} items={[{ value: "", label: "All" }, { value: "IMAGE", label: "Images" }, { value: "VIDEO", label: "Videos" }]} />}
      </div>
      <Dropzone compact multiple={multiple} accept={fixedType === "IMAGE" ? "image/jpeg,image/png,image/webp" : fixedType === "VIDEO" ? "video/mp4,video/quicktime,video/webm" : undefined} onUploaded={(assets) => { refetch(); setSelected((s) => (multiple ? [...s, ...assets] : assets.slice(0, 1))); }} />
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
        {isLoading && Array.from({ length: 10 }).map((_, i) => <Skeleton key={i} className="aspect-square" />)}
        {data?.items.map((a) => {
          const idx = selected.findIndex((s) => s.id === a.id);
          return (
            <motion.button key={a.id} type="button" whileHover={{ y: -2 }} onClick={() => toggle(a)} className={cn("group relative aspect-square overflow-hidden rounded-xl bg-surface-3 text-left ring-1 transition-all ring-focus", idx >= 0 ? "ring-2 ring-violet-400" : "ring-border hover:ring-border-strong")}>
              {a.posterUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={a.posterUrl} alt={a.name} className="size-full object-cover" loading="lazy" />
              ) : <div className="grid size-full place-items-center text-subtle"><Film className="size-6" /></div>}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-2 pt-6">
                <div className="truncate text-[11px] font-medium">{a.name}</div>
                <div className="text-[10px] text-white/60">{a.width && a.height ? `${a.width}×${a.height} · ` : ""}{a.durationSec ? `${fmtDur(a.durationSec)} · ` : ""}{fmtBytes(a.sizeBytes)}</div>
              </div>
              {a.type === "VIDEO" && <span className="absolute left-2 top-2 rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] font-medium">VIDEO</span>}
              {idx >= 0 && <span className="absolute right-2 top-2 grid size-6 place-items-center rounded-full bg-violet-500 text-[11px] font-semibold shadow-lg">{multiple ? idx + 1 : <Check className="size-3.5" />}</span>}
            </motion.button>
          );
        })}
      </div>
      {data && !data.items.length && <div className="py-10 text-center text-sm text-muted">No media yet. Upload something above.</div>}
    </Dialog>
  );
}
