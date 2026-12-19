"use client";
import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { AlignCenter, AlignLeft, AlignRight, Download, Film, ImagePlus, Layers, Plus, Save, Sparkles, Stamp, Trash2, Type, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/client/api";
import { uploadFile } from "@/lib/client/upload";
import { useIntegrations, useMe } from "@/lib/client/hooks";
import type { Asset } from "@/lib/client/types";
import { cn } from "@/lib/client/cn";
import { fmtDur } from "@/lib/platforms/validate";
import { PLATFORM_META, type PlatformId } from "@/lib/platforms/meta";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Callout, Switch, Tip } from "@/components/ui/misc";
import { Dialog } from "@/components/ui/dialog";
import { MediaPicker } from "@/components/media/media-picker";
import { PlatformIcon } from "@/components/shared/platform-icon";
import { TEMPLATES, defaultDesign, draw, exportJpeg, loadImage, newId, type Design, type Hit, type Layer, type TextLayer } from "./render";

type Thumb = { id: string; template: string; width: number; height: number; asset: Asset; createdAt: string };

export function ThumbnailStudio() {
  const params = useSearchParams();
  const qc = useQueryClient();
  const { data: me } = useMe();
  const { data: integ } = useIntegrations();
  const [d, setD] = React.useState<Design>(() => defaultDesign());
  const [selected, setSelected] = React.useState<string | null>(null);
  const [images, setImages] = React.useState<Map<string, HTMLImageElement>>(new Map());
  const [picker, setPicker] = React.useState<null | "bg" | "logo" | "video">(null);
  const [video, setVideo] = React.useState<Asset | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [multi, setMulti] = React.useState<string[]>([]);
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const hits = React.useRef<Hit[]>([]);
  const drag = React.useRef<{ id: string | "bg"; sx: number; sy: number; ox: number; oy: number } | null>(null);
  const t = TEMPLATES.find((x) => x.id === d.template)!;

  // preload images
  const urls = React.useMemo(() => [d.bg?.url, ...d.layers.filter((l): l is Extract<Layer, { kind: "logo" }> => l.kind === "logo").map((l) => l.url)].filter(Boolean) as string[], [d]);
  React.useEffect(() => {
    urls.filter((u) => !images.has(u)).forEach((u) => loadImage(u).then((img) => setImages((m) => new Map(m).set(u, img))).catch((e) => toast.error(errMsg(e))));
  }, [urls.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps

  // preselect from ?asset=
  const preId = params.get("asset");
  const { data: pre } = useQuery({ queryKey: ["media", "one", preId], queryFn: async () => (await api<{ items: Asset[] }>("/api/media?take=200")).items.find((a) => a.id === preId) ?? null, enabled: Boolean(preId) });
  React.useEffect(() => { if (pre) pick("bg", pre); }, [pre]); // eslint-disable-line react-hooks/exhaustive-deps

  // brand handle default
  React.useEffect(() => {
    if (me?.settings?.brandHandle && !d.layers.some((l) => l.kind === "text" && l.role === "handle")) {
      setD((x) => ({ ...x, layers: [...x.layers, { id: newId(), kind: "text", role: "handle", text: `@${me.settings!.brandHandle!.replace(/^@/, "")}`, x: 0.88, y: 0.07, size: 0.035, color: "#ffffff", font: "sans", weight: 600, uppercase: false, stroke: false, shadow: true, box: false, boxColor: "#000000", align: "center", maxWidth: 0.3 }] }));
    }
  }, [me?.settings?.brandHandle]); // eslint-disable-line react-hooks/exhaustive-deps

  // render
  React.useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    c.width = t.w; c.height = t.h;
    const ctx = c.getContext("2d")!;
    hits.current = draw(ctx, d, t.w, t.h, images);
    const h = hits.current.find((x) => x.id === selected);
    if (h) { ctx.save(); ctx.setLineDash([12, 8]); ctx.lineWidth = Math.max(2, t.w / 400); ctx.strokeStyle = "#22d3ee"; ctx.strokeRect(h.x, h.y, h.w, h.h); ctx.restore(); }
  }, [d, images, selected, t]);
  // re-render once web fonts are ready
  React.useEffect(() => { document.fonts?.ready.then(() => setD((x) => ({ ...x }))); }, []);

  const toCanvas = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * t.w, y: ((e.clientY - r.top) / r.height) * t.h };
  };
  const onDown = (e: React.PointerEvent) => {
    const p = toCanvas(e);
    const hit = [...hits.current].reverse().find((h) => p.x >= h.x && p.x <= h.x + h.w && p.y >= h.y && p.y <= h.y + h.h);
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    if (hit) {
      const l = d.layers.find((x) => x.id === hit.id)!;
      setSelected(hit.id);
      drag.current = { id: hit.id, sx: p.x, sy: p.y, ox: l.x, oy: l.y };
    } else if (d.bg) {
      setSelected(null);
      drag.current = { id: "bg", sx: p.x, sy: p.y, ox: d.bg.ox, oy: d.bg.oy };
    } else setSelected(null);
  };
  const onMove = (e: React.PointerEvent) => {
    const g = drag.current;
    if (!g) return;
    const p = toCanvas(e);
    if (g.id === "bg" && d.bg) {
      const clamp = (v: number) => Math.max(-1, Math.min(1, v));
      setD((x) => ({ ...x, bg: x.bg && { ...x.bg, ox: clamp(g.ox + ((p.x - g.sx) / t.w) * 2), oy: clamp(g.oy + ((p.y - g.sy) / t.h) * 2) } }));
    } else {
      const nx = Math.max(0, Math.min(1, g.ox + (p.x - g.sx) / t.w));
      const ny = Math.max(0, Math.min(1, g.oy + (p.y - g.sy) / t.h));
      setD((x) => ({ ...x, layers: x.layers.map((l) => (l.id === g.id ? { ...l, x: nx, y: ny } : l)) }));
    }
  };
  const onUp = () => { drag.current = null; };

  const updateLayer = (id: string, patch: Partial<TextLayer> | Partial<Layer>) => setD((x) => ({ ...x, layers: x.layers.map((l) => (l.id === id ? ({ ...l, ...patch } as Layer) : l)) }));
  const removeLayer = (id: string) => { setD((x) => ({ ...x, layers: x.layers.filter((l) => l.id !== id) })); setSelected(null); };
  const addText = (role: TextLayer["role"]) => {
    const l: TextLayer = { id: newId(), kind: "text", role, text: role === "subtitle" ? "Subtitle text" : "New headline", x: 0.5, y: role === "subtitle" ? 0.82 : 0.5, size: role === "subtitle" ? 0.05 : 0.1, color: "#ffffff", font: role === "subtitle" ? "sans" : "display", weight: role === "subtitle" ? 600 : 700, uppercase: role !== "subtitle", stroke: false, shadow: true, box: role === "subtitle", boxColor: "#000000cc", align: "center", maxWidth: 0.85 };
    setD((x) => ({ ...x, layers: [...x.layers, l] }));
    setSelected(l.id);
  };

  async function pick(kind: "bg" | "logo" | "video", a: Asset) {
    if (kind === "video" || (kind === "bg" && a.type === "VIDEO")) { setVideo(a); return; }
    if (kind === "bg") setD((x) => ({ ...x, bg: { assetId: a.id, url: a.url, zoom: 1, ox: 0, oy: 0 } }));
    else {
      const l: Layer = { id: newId(), kind: "logo", assetId: a.id, url: a.url, x: 0.1, y: 0.1, scale: 0.14, round: false };
      setD((x) => ({ ...x, layers: [...x.layers, l] }));
      setSelected(l.id);
    }
  }

  const saveThumb = async (templateId: string) => {
    const tpl = TEMPLATES.find((x) => x.id === templateId)!;
    const design = { ...d, template: templateId };
    const blob = await exportJpeg(design, tpl, images);
    const asset = await uploadFile(blob, { name: `Thumbnail – ${tpl.label}`, prefix: "thumbnails", source: "THUMBNAIL_STUDIO", category: "THUMBNAILS", tags: ["thumbnail", tpl.id] });
    await api("/api/thumbnails", { body: { assetId: asset.id, sourceAssetId: d.bg?.assetId ?? null, template: tpl.id, width: tpl.w, height: tpl.h, design: design as unknown as Record<string, unknown> } });
  };
  const save = async () => {
    setBusy("save");
    try {
      const list = multi.length ? multi : [d.template];
      for (const id of list) await saveThumb(id);
      toast.success(`${list.length} thumbnail${list.length > 1 ? "s" : ""} saved`, { description: "Choose them per platform in the composer." });
      qc.invalidateQueries({ queryKey: ["thumbnails"] });
      qc.invalidateQueries({ queryKey: ["media"] });
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(null); }
  };
  const download = async () => {
    const blob = await exportJpeg(d, t, images);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `thumbnail-${t.id}.jpg`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const sel = d.layers.find((l) => l.id === selected);
  const platformNote = PLATFORM_META[t.platform as PlatformId]?.thumbnail.note;

  return (
    <div className="grid gap-6 xl:grid-cols-[260px_1fr_320px]">
      {/* LEFT: templates + sources */}
      <div className="space-y-6">
        <Card>
          <CardHeader title="Template" description="Platform sizes" />
          <CardBody className="space-y-1.5">
            {TEMPLATES.map((x) => (
              <button key={x.id} onClick={() => setD((v) => ({ ...v, template: x.id }))} className={cn("relative flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-sm transition-colors", d.template === x.id ? "text-fg" : "text-muted hover:text-fg")}>
                {d.template === x.id && <motion.span layoutId="tpl" className="absolute inset-0 rounded-xl bg-surface-3 ring-1 ring-border-strong" />}
                <span className="relative grid w-9 place-items-center"><span className="block rounded-[3px] border border-current/60 bg-current/10" style={{ width: x.w > x.h ? 28 : (28 * x.w) / x.h * 0.75, height: x.w > x.h ? (28 * x.h) / x.w : 21 }} /></span>
                <span className="relative flex-1">{x.label}<span className="block text-[11px] text-subtle">{x.w}×{x.h} · {x.ratio}</span></span>
                <span className="relative"><PlatformIcon platform={x.platform as PlatformId} size="xs" /></span>
              </button>
            ))}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Background" />
          <CardBody className="space-y-2">
            <Button variant="secondary" className="w-full justify-start" onClick={() => setPicker("bg")}><ImagePlus /> Image from library</Button>
            <Button variant="secondary" className="w-full justify-start" onClick={() => setPicker("video")}><Film /> Extract video frame</Button>
            <Button asChild variant="secondary" className="w-full justify-start"><Link href={`/studio?mode=image&aspect=${t.w > t.h ? "16:9" : t.w === t.h ? "1:1" : t.ratio === "4:5" ? "3:4" : "9:16"}&purpose=thumbnail`}><Sparkles className="text-fuchsia-300" /> Generate with AI</Link></Button>
            {d.bg && (
              <div className="space-y-2 pt-2">
                <Field label="Zoom / crop" hint={`${Math.round(d.bg.zoom * 100)}%`}>
                  <input type="range" min={1} max={3} step={0.01} value={d.bg.zoom} onChange={(e) => setD((x) => ({ ...x, bg: x.bg && { ...x.bg, zoom: Number(e.target.value) } }))} className="w-full accent-violet-500" />
                </Field>
                <div className="text-[11px] text-subtle">Drag the image on the canvas to reposition.</div>
                <Button size="sm" variant="ghost" onClick={() => setD((x) => ({ ...x, bg: null }))}><Trash2 /> Remove background</Button>
              </div>
            )}
            <Field label="Background colour"><Input type="color" value={d.bgColor} onChange={(e) => setD((x) => ({ ...x, bgColor: e.target.value }))} className="h-9 p-1" /></Field>
          </CardBody>
        </Card>
      </div>

      {/* CENTER: canvas */}
      <div className="min-w-0 space-y-4">
        <Card className="p-4">
          <div className="grid place-items-center rounded-xl bg-[repeating-conic-gradient(#11152a_0%_25%,#0d1022_0%_50%)] bg-[length:24px_24px] p-4">
            <motion.canvas key={t.id} ref={canvas} initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }}
              onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
              className="max-h-[62vh] w-auto max-w-full cursor-move touch-none rounded-lg shadow-2xl shadow-black/60"
              style={{ aspectRatio: `${t.w}/${t.h}` }} aria-label="Thumbnail canvas" />
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <span>{t.label} · {t.w}×{t.h}{t.maxBytes ? " · exported under 2 MB" : ""}</span>
            <span>Click a layer to select it, drag to move.</span>
          </div>
        </Card>
        {platformNote && <Callout tone="info" title={`How ${PLATFORM_META[t.platform as PlatformId].name} uses thumbnails`}>{platformNote}</Callout>}
        <Card>
          <CardHeader title="Save" description="Saved thumbnails appear in the composer's thumbnail picker." />
          <CardBody className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {TEMPLATES.map((x) => (
                <label key={x.id} className={cn("flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs", multi.includes(x.id) ? "border-violet-400/50 bg-violet-500/15 text-violet-100" : "border-border text-muted")}>
                  <input type="checkbox" className="hidden" checked={multi.includes(x.id)} onChange={(e) => setMulti((m) => (e.target.checked ? [...m, x.id] : m.filter((y) => y !== x.id)))} />{x.label} {x.ratio}
                </label>
              ))}
            </div>
            <div className="text-[11px] text-subtle">{multi.length ? `Export the same design in ${multi.length} sizes (layers keep relative positions).` : "Tick sizes above to resize and export several at once, or save just the current template."}</div>
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" onClick={save} loading={busy === "save"}><Save /> Save {multi.length ? `${multi.length} sizes` : "thumbnail"}</Button>
              <Button variant="secondary" onClick={download}><Download /> Download JPG</Button>
            </div>
          </CardBody>
        </Card>
        <SavedThumbs />
      </div>

      {/* RIGHT: layers + inspector */}
      <div className="space-y-6">
        <Card>
          <CardHeader icon={<Layers />} title="Layers" action={<div className="flex gap-1">
            <Tip content="Add headline"><Button size="icon-sm" variant="ghost" onClick={() => addText("headline")} aria-label="Add headline"><Type /></Button></Tip>
            <Tip content="Add subtitle"><Button size="icon-sm" variant="ghost" onClick={() => addText("subtitle")} aria-label="Add subtitle"><Plus /></Button></Tip>
            <Tip content="Add logo / branding"><Button size="icon-sm" variant="ghost" onClick={() => setPicker("logo")} aria-label="Add logo"><Stamp /></Button></Tip>
          </div>} />
          <CardBody className="space-y-1">
            {[...d.layers].reverse().map((l) => (
              <button key={l.id} onClick={() => setSelected(l.id)} className={cn("flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs", selected === l.id ? "bg-cyan-400/10 text-fg ring-1 ring-cyan-300/30" : "text-muted hover:bg-white/[0.03]")}>
                {l.kind === "logo" ? <Stamp className="size-3.5" /> : <Type className="size-3.5" />}
                <span className="flex-1 truncate">{l.kind === "logo" ? "Logo" : l.text || "(empty)"}</span>
                <span className="text-[10px] text-subtle">{l.kind === "text" ? l.role : "brand"}</span>
              </button>
            ))}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Style" />
          <CardBody className="space-y-3">
            <Field label="Overlay">
              <Select value={d.overlay} onChange={(e) => setD((x) => ({ ...x, overlay: e.target.value as Design["overlay"] }))}>
                <option value="none">None</option><option value="bottom">Bottom fade</option><option value="left">Left fade</option><option value="vignette">Vignette</option><option value="duotone">Duotone (accent)</option>
              </Select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Accent"><Input type="color" value={d.accent} onChange={(e) => setD((x) => ({ ...x, accent: e.target.value }))} className="h-9 p-1" /></Field>
              <label className="flex items-end justify-between gap-2 pb-2 text-xs text-muted">Border <Switch checked={d.border} onCheckedChange={(v) => setD((x) => ({ ...x, border: v }))} /></label>
            </div>
          </CardBody>
        </Card>
        <AnimatePresence mode="wait">
          {sel && (
            <motion.div key={sel.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
              <Card>
                <CardHeader title={sel.kind === "logo" ? "Logo" : sel.role === "subtitle" ? "Subtitle" : sel.role === "handle" ? "Handle / branding" : "Headline"} action={<Button size="icon-sm" variant="ghost" onClick={() => removeLayer(sel.id)} aria-label="Delete layer" className="hover:text-rose-300"><Trash2 /></Button>} />
                <CardBody className="space-y-3">
                  {sel.kind === "text" ? (
                    <>
                      <Textarea rows={2} value={sel.text} onChange={(e) => updateLayer(sel.id, { text: e.target.value })} />
                      <Field label="Size" hint={`${Math.round(sel.size * 1000) / 10}%`}><input type="range" min={0.02} max={0.25} step={0.005} value={sel.size} onChange={(e) => updateLayer(sel.id, { size: Number(e.target.value) })} className="w-full accent-violet-500" /></Field>
                      <Field label="Max width" hint={`${Math.round(sel.maxWidth * 100)}%`}><input type="range" min={0.2} max={1} step={0.01} value={sel.maxWidth} onChange={(e) => updateLayer(sel.id, { maxWidth: Number(e.target.value) })} className="w-full accent-violet-500" /></Field>
                      <div className="grid grid-cols-2 gap-3">
                        <Field label="Colour"><Input type="color" value={sel.color} onChange={(e) => updateLayer(sel.id, { color: e.target.value })} className="h-9 p-1" /></Field>
                        <Field label="Font"><Select value={sel.font} onChange={(e) => updateLayer(sel.id, { font: e.target.value as "display" })}><option value="display">Display</option><option value="sans">Sans</option></Select></Field>
                      </div>
                      <div className="flex items-center gap-1">
                        {(["left", "center", "right"] as const).map((a) => <Button key={a} size="icon-sm" variant={sel.align === a ? "secondary" : "ghost"} onClick={() => updateLayer(sel.id, { align: a })} aria-label={`Align ${a}`}>{a === "left" ? <AlignLeft /> : a === "center" ? <AlignCenter /> : <AlignRight />}</Button>)}
                        <Select value={String(sel.weight)} onChange={(e) => updateLayer(sel.id, { weight: Number(e.target.value) })} className="ml-auto h-8 w-auto text-xs"><option value="500">Medium</option><option value="600">Semibold</option><option value="700">Bold</option></Select>
                      </div>
                      <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs text-muted">
                        {([["uppercase", "Uppercase"], ["shadow", "Shadow"], ["stroke", "Outline"], ["box", "Highlight box"]] as const).map(([k, label]) => (
                          <label key={k} className="flex items-center justify-between gap-2">{label}<Switch checked={Boolean(sel[k])} onCheckedChange={(v) => updateLayer(sel.id, { [k]: v })} /></label>
                        ))}
                      </div>
                      {sel.box && <Field label="Box colour"><Input type="color" value={sel.boxColor.slice(0, 7)} onChange={(e) => updateLayer(sel.id, { boxColor: e.target.value })} className="h-9 p-1" /></Field>}
                    </>
                  ) : (
                    <>
                      <Field label="Size" hint={`${Math.round(sel.scale * 100)}%`}><input type="range" min={0.04} max={0.5} step={0.005} value={sel.scale} onChange={(e) => updateLayer(sel.id, { scale: Number(e.target.value) })} className="w-full accent-violet-500" /></Field>
                      <label className="flex items-center justify-between text-xs text-muted">Circular crop <Switch checked={sel.round} onCheckedChange={(v) => updateLayer(sel.id, { round: v })} /></label>
                    </>
                  )}
                </CardBody>
              </Card>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <MediaPicker open={picker === "bg" || picker === "logo"} onOpenChange={(o) => !o && setPicker(null)} multiple={false} type={picker === "logo" ? "IMAGE" : undefined} title={picker === "logo" ? "Choose a logo" : "Choose a background"} onPick={(a) => a[0] && pick(picker as "bg" | "logo", a[0])} />
      <MediaPicker open={picker === "video"} onOpenChange={(o) => !o && setPicker(null)} multiple={false} type="VIDEO" title="Choose a video" onPick={(a) => a[0] && setVideo(a[0])} />
      <FrameExtractor video={video} serverFfmpeg={Boolean(integ?.ffmpeg)} onClose={() => setVideo(null)} onFrame={(a) => { setVideo(null); pick("bg", a); qc.invalidateQueries({ queryKey: ["media"] }); }} />
    </div>
  );
}

function SavedThumbs() {
  const { data } = useQuery({ queryKey: ["thumbnails"], queryFn: () => api<{ items: Thumb[] }>("/api/thumbnails") });
  if (!data?.items.length) return null;
  return (
    <Card>
      <CardHeader title="Saved thumbnails" description={`${data.items.length} total`} />
      <CardBody className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {data.items.slice(0, 12).map((x) => (
          <a key={x.id} href={`${x.asset.url}?download=1`} className="group overflow-hidden rounded-lg bg-surface-3 ring-1 ring-border hover:ring-border-strong" title="Download">
            <img src={x.asset.url} alt="" className="aspect-video w-full object-cover" /> {/* eslint-disable-line @next/next/no-img-element */}
            <div className="px-2 py-1 text-[10px] text-muted">{TEMPLATES.find((t) => t.id === x.template)?.label ?? x.template}</div>
          </a>
        ))}
      </CardBody>
    </Card>
  );
}


function FrameExtractor({ video, onClose, onFrame, serverFfmpeg }: { video: Asset | null; onClose: () => void; onFrame: (a: Asset) => void; serverFfmpeg: boolean }) {
  const ref = React.useRef<HTMLVideoElement>(null);
  const [t, setT] = React.useState(0);
  const [busy, setBusy] = React.useState(false);
  const capture = async () => {
    if (!video) return;
    setBusy(true);
    try {
      if (serverFfmpeg) {
        onFrame(await api<Asset>("/api/media/frame", { body: { assetId: video.id, atSec: t } }));
      } else {
        const v = ref.current!;
        const c = document.createElement("canvas");
        c.width = v.videoWidth; c.height = v.videoHeight;
        c.getContext("2d")!.drawImage(v, 0, 0);
        const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Capture failed"))), "image/jpeg", 0.92));
        onFrame(await uploadFile(blob, { name: `${video.name} – frame ${t.toFixed(1)}s`, prefix: "frames", source: "FRAME_EXTRACT", category: "THUMBNAILS", tags: ["frame"] }));
      }
      toast.success("Frame captured");
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open={Boolean(video)} onOpenChange={(o) => !o && onClose()} size="lg" title="Extract a frame" description={serverFfmpeg ? "Exact full-resolution frame extracted on the server with ffmpeg." : "Frame captured in your browser."}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={capture}><Wand2 /> Use frame at {t.toFixed(1)}s</Button></>}>
      {video && (
        <div className="space-y-3">
          <video ref={ref} src={video.url} crossOrigin="anonymous" className="max-h-[50vh] w-full rounded-xl bg-black" muted playsInline preload="auto" onTimeUpdate={(e) => setT(e.currentTarget.currentTime)} onLoadedMetadata={(e) => (e.currentTarget.currentTime = Math.min(1, (video.durationSec ?? 2) / 2))} />
          <input type="range" min={0} max={video.durationSec ?? 1} step={0.05} value={t} onChange={(e) => { const v = Number(e.target.value); setT(v); if (ref.current) ref.current.currentTime = v; }} className="w-full accent-violet-500" aria-label="Frame position" />
          <div className="flex justify-between text-xs text-muted"><span>{fmtDur(t)}</span><span>{video.durationSec ? fmtDur(video.durationSec) : ""}</span></div>
        </div>
      )}
    </Dialog>
  );
}
