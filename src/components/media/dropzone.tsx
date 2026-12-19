"use client";
import * as React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, CloudUpload, Loader2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { uploadFile } from "@/lib/client/upload";
import type { Asset } from "@/lib/client/types";
import { cn, fmtBytes } from "@/lib/client/cn";
import { errMsg } from "@/lib/client/api";

type Item = { id: string; name: string; size: number; progress: number; state: "uploading" | "done" | "error"; error?: string };

export function Dropzone({ onUploaded, accept = "image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm", category, multiple = true, compact, className, label }: {
  onUploaded: (assets: Asset[]) => void;
  accept?: string;
  category?: string;
  multiple?: boolean;
  compact?: boolean;
  className?: string;
  label?: string;
}) {
  const [drag, setDrag] = React.useState(false);
  const [items, setItems] = React.useState<Item[]>([]);
  const input = React.useRef<HTMLInputElement>(null);

  const handle = async (files: FileList | File[]) => {
    const list = Array.from(files).filter((f) => accept.split(",").some((a) => f.type === a.trim() || (a.endsWith("/*") && f.type.startsWith(a.slice(0, -1)))));
    if (list.length < files.length) toast.error("Some files were skipped: unsupported type.");
    const queued = list.map((f) => ({ file: f, item: { id: crypto.randomUUID(), name: f.name, size: f.size, progress: 0, state: "uploading" as const } }));
    setItems((prev) => [...queued.map((q) => q.item), ...prev].slice(0, 8));
    const done: Asset[] = [];
    // Upload sequentially to keep memory and bandwidth predictable for large videos.
    for (const { file, item } of queued) {
      try {
        const asset = await uploadFile(file, { category, onProgress: (p) => setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, progress: p } : x))) });
        setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, progress: 1, state: "done" } : x)));
        done.push(asset);
      } catch (e) {
        setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, state: "error", error: errMsg(e) } : x)));
        toast.error(`${file.name}: ${errMsg(e)}`);
      }
    }
    if (done.length) onUploaded(done);
    setTimeout(() => setItems((prev) => prev.filter((x) => x.state === "uploading" || x.state === "error")), 2500);
  };

  return (
    <div className={className}>
      <motion.div
        role="button"
        tabIndex={0}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
        onClick={() => input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); if (e.dataTransfer.files.length) handle(e.dataTransfer.files); }}
        animate={{ scale: drag ? 1.01 : 1 }}
        className={cn(
          "group relative flex cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border border-dashed text-center transition-colors ring-focus",
          drag ? "border-violet-400/70 bg-violet-500/10" : "border-border-strong bg-white/[0.015] hover:border-violet-400/40 hover:bg-violet-500/[0.04]",
          compact ? "px-4 py-5" : "px-6 py-10",
        )}
      >
        <motion.div animate={{ y: drag ? -4 : 0 }} className={cn("grid place-items-center rounded-2xl bg-gradient-to-br from-violet-500/25 to-cyan-400/15 text-violet-200 ring-1 ring-violet-400/25", compact ? "size-9" : "size-12")}>
          <CloudUpload className={compact ? "size-4" : "size-5"} />
        </motion.div>
        <div className={cn("font-medium", compact ? "mt-2 text-xs" : "mt-3 text-sm")}>{label ?? (drag ? "Drop to upload" : "Drag & drop media, or click to browse")}</div>
        {!compact && <div className="mt-1 text-xs text-muted">JPG, PNG, WebP, GIF, MP4, MOV, WebM · up to 1 GB</div>}
        <input ref={input} type="file" hidden multiple={multiple} accept={accept} onChange={(e) => { if (e.target.files?.length) handle(e.target.files); e.target.value = ""; }} />
      </motion.div>
      <AnimatePresence initial={false}>
        {items.map((it) => (
          <motion.div key={it.id} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
            <div className="mt-2 flex items-center gap-3 rounded-xl border border-border bg-surface/60 px-3 py-2">
              {it.state === "uploading" && <Loader2 className="size-4 animate-spin text-violet-300" />}
              {it.state === "done" && <CheckCircle2 className="size-4 text-emerald-400" />}
              {it.state === "error" && <XCircle className="size-4 text-rose-400" />}
              <div className="min-w-0 flex-1">
                <div className="flex justify-between gap-2 text-xs"><span className="truncate">{it.name}</span><span className="shrink-0 text-subtle">{it.state === "error" ? "Failed" : `${Math.round(it.progress * 100)}% · ${fmtBytes(it.size)}`}</span></div>
                <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/5">
                  <motion.div className={cn("h-full rounded-full", it.state === "error" ? "bg-rose-500" : "bg-gradient-to-r from-violet-500 to-cyan-400")} animate={{ width: `${Math.round(it.progress * 100)}%` }} transition={{ ease: "easeOut" }} />
                </div>
              </div>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
