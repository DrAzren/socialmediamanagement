/** Pure canvas renderer for thumbnail designs – used for live preview and export. */

export type Template = { id: string; label: string; platform: string; w: number; h: number; ratio: string; maxBytes?: number };
export const TEMPLATES: Template[] = [
  { id: "youtube", label: "YouTube", platform: "YOUTUBE", w: 1280, h: 720, ratio: "16:9", maxBytes: 2 * 1024 * 1024 },
  { id: "ig-feed", label: "Instagram Feed", platform: "INSTAGRAM", w: 1080, h: 1350, ratio: "4:5" },
  { id: "ig-reels", label: "Instagram Reels", platform: "INSTAGRAM", w: 1080, h: 1920, ratio: "9:16" },
  { id: "tiktok", label: "TikTok", platform: "TIKTOK", w: 1080, h: 1920, ratio: "9:16" },
  { id: "fb-square", label: "Facebook Square", platform: "FACEBOOK_PAGE", w: 1080, h: 1080, ratio: "1:1" },
  { id: "fb-wide", label: "Facebook Wide", platform: "FACEBOOK_PAGE", w: 1280, h: 720, ratio: "16:9" },
];

export type TextLayer = {
  id: string;
  kind: "text";
  role: "headline" | "subtitle" | "handle";
  text: string;
  x: number; // 0..1 centre
  y: number; // 0..1 centre
  size: number; // fraction of min(w,h)
  color: string;
  font: "display" | "sans";
  weight: number;
  uppercase: boolean;
  stroke: boolean;
  shadow: boolean;
  box: boolean;
  boxColor: string;
  align: "left" | "center" | "right";
  maxWidth: number; // fraction of width
};
export type LogoLayer = { id: string; kind: "logo"; assetId: string; url: string; x: number; y: number; scale: number; round: boolean };
export type Layer = TextLayer | LogoLayer;

export type Design = {
  template: string;
  bg: { assetId: string; url: string; zoom: number; ox: number; oy: number } | null;
  bgColor: string;
  overlay: "none" | "bottom" | "left" | "vignette" | "duotone";
  accent: string;
  border: boolean;
  layers: Layer[];
};

export type Hit = { id: string; x: number; y: number; w: number; h: number };

export function fontFamily(kind: "display" | "sans") {
  if (typeof window === "undefined") return "sans-serif";
  const cs = getComputedStyle(document.documentElement);
  const v = cs.getPropertyValue(kind === "display" ? "--font-sora" : "--font-geist-sans").trim();
  return v ? `${v}, ui-sans-serif, system-ui, sans-serif` : "ui-sans-serif, system-ui, sans-serif";
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    const words = para.split(/\s+/).filter(Boolean);
    let line = "";
    for (const w of words) {
      const t = line ? `${line} ${w}` : w;
      if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t;
    }
    out.push(line);
  }
  return out;
}

export function draw(ctx: CanvasRenderingContext2D, d: Design, W: number, H: number, images: Map<string, HTMLImageElement>): Hit[] {
  const hits: Hit[] = [];
  ctx.save();
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = d.bgColor;
  ctx.fillRect(0, 0, W, H);

  const bgImg = d.bg ? images.get(d.bg.url) : undefined;
  if (d.bg && bgImg && bgImg.naturalWidth) {
    const scale = Math.max(W / bgImg.naturalWidth, H / bgImg.naturalHeight) * d.bg.zoom;
    const iw = bgImg.naturalWidth * scale;
    const ih = bgImg.naturalHeight * scale;
    const maxX = Math.max(0, (iw - W) / 2);
    const maxY = Math.max(0, (ih - H) / 2);
    const x = (W - iw) / 2 + d.bg.ox * maxX;
    const y = (H - ih) / 2 + d.bg.oy * maxY;
    ctx.drawImage(bgImg, x, y, iw, ih);
  } else if (!d.bg) {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, d.bgColor);
    g.addColorStop(1, d.accent + "66");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  // Overlays
  if (d.overlay === "bottom") {
    const g = ctx.createLinearGradient(0, H * 0.35, 0, H);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(0,0,0,0.85)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  } else if (d.overlay === "left") {
    const g = ctx.createLinearGradient(0, 0, W * 0.75, 0);
    g.addColorStop(0, "rgba(0,0,0,0.85)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  } else if (d.overlay === "vignette") {
    const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.75);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(0,0,0,0.75)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  } else if (d.overlay === "duotone") {
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = d.accent;
    ctx.globalAlpha = 0.55;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

  const base = Math.min(W, H);
  for (const l of d.layers) {
    if (l.kind === "logo") {
      const img = images.get(l.url);
      if (!img?.naturalWidth) continue;
      const w = base * l.scale;
      const h = (w * img.naturalHeight) / img.naturalWidth;
      const x = l.x * W - w / 2;
      const y = l.y * H - h / 2;
      ctx.save();
      if (l.round) { ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, Math.min(w, h) / 2, 0, Math.PI * 2); ctx.clip(); }
      ctx.drawImage(img, x, y, w, h);
      ctx.restore();
      hits.push({ id: l.id, x, y, w, h });
      continue;
    }
    if (!l.text.trim()) continue;
    const px = Math.round(base * l.size);
    ctx.font = `${l.weight} ${px}px ${fontFamily(l.font)}`;
    ctx.textBaseline = "middle";
    ctx.textAlign = l.align;
    const text = l.uppercase ? l.text.toUpperCase() : l.text;
    const lines = wrap(ctx, text, W * l.maxWidth);
    const lh = px * 1.12;
    const blockH = lh * lines.length;
    const widths = lines.map((ln) => ctx.measureText(ln).width);
    const blockW = Math.max(...widths);
    const cx = l.x * W;
    const top = l.y * H - blockH / 2;
    const left = l.align === "center" ? cx - blockW / 2 : l.align === "left" ? cx - (W * l.maxWidth) / 2 : cx + (W * l.maxWidth) / 2 - blockW;
    const anchorX = l.align === "center" ? cx : l.align === "left" ? cx - (W * l.maxWidth) / 2 : cx + (W * l.maxWidth) / 2;

    lines.forEach((ln, i) => {
      const y = top + lh * i + lh / 2;
      const w = widths[i];
      if (l.box) {
        const padX = px * 0.28;
        const padY = px * 0.12;
        const bx = l.align === "center" ? cx - w / 2 : l.align === "left" ? anchorX : anchorX - w;
        ctx.fillStyle = l.boxColor;
        roundRect(ctx, bx - padX, y - lh / 2 - padY + px * 0.06, w + padX * 2, lh + padY * 2 - px * 0.12, px * 0.18);
        ctx.fill();
      }
      ctx.save();
      if (l.shadow) { ctx.shadowColor = "rgba(0,0,0,0.6)"; ctx.shadowBlur = px * 0.25; ctx.shadowOffsetY = px * 0.06; }
      if (l.stroke) { ctx.lineWidth = Math.max(2, px * 0.09); ctx.strokeStyle = "rgba(0,0,0,0.9)"; ctx.lineJoin = "round"; ctx.strokeText(ln, anchorX, y); }
      ctx.fillStyle = l.color;
      ctx.fillText(ln, anchorX, y);
      ctx.restore();
    });
    hits.push({ id: l.id, x: left - px * 0.3, y: top - px * 0.15, w: blockW + px * 0.6, h: blockH + px * 0.3 });
  }

  if (d.border) {
    ctx.lineWidth = base * 0.012;
    ctx.strokeStyle = d.accent;
    ctx.strokeRect(ctx.lineWidth / 2, ctx.lineWidth / 2, W - ctx.lineWidth, H - ctx.lineWidth);
  }
  ctx.restore();
  return hits;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load image ${url}`));
    img.src = url;
  });
}

export async function exportJpeg(d: Design, t: Template, images: Map<string, HTMLImageElement>): Promise<Blob> {
  const c = document.createElement("canvas");
  c.width = t.w;
  c.height = t.h;
  draw(c.getContext("2d")!, d, t.w, t.h, images);
  for (const q of [0.92, 0.85, 0.78, 0.7, 0.6]) {
    const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Export failed"))), "image/jpeg", q));
    if (!t.maxBytes || blob.size <= t.maxBytes) return blob;
  }
  throw new Error("Could not compress the thumbnail under the platform size limit.");
}

export const newId = () => Math.random().toString(36).slice(2, 10);

export function defaultDesign(template = "youtube"): Design {
  return {
    template,
    bg: null,
    bgColor: "#0b0d1a",
    overlay: "bottom",
    accent: "#8b5cf6",
    border: false,
    layers: [
      { id: newId(), kind: "text", role: "headline", text: "3 SIGNS YOU'RE BURNING OUT", x: 0.5, y: 0.7, size: 0.12, color: "#ffffff", font: "display", weight: 700, uppercase: true, stroke: false, shadow: true, box: false, boxColor: "#8b5cf6", align: "center", maxWidth: 0.88 },
      { id: newId(), kind: "text", role: "subtitle", text: "and what actually helps", x: 0.5, y: 0.86, size: 0.055, color: "#0b0d1a", font: "sans", weight: 600, uppercase: false, stroke: false, shadow: false, box: true, boxColor: "#22d3ee", align: "center", maxWidth: 0.8 },
    ],
  };
}
