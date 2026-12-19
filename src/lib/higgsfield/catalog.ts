/**
 * Higgsfield model catalogue (client-safe). Endpoints and parameters are copied from the
 * official docs (docs.higgsfield.ai). Add models here – the Studio UI renders from this list.
 */

export type HFParam =
  | { key: string; label: string; type: "select"; options: (string | number)[]; default: string | number }
  | { key: string; label: string; type: "boolean"; default: boolean }
  | { key: string; label: string; type: "number"; min: number; max: number; step?: number; default?: number };

export type HFModel = {
  id: string;
  name: string;
  provider: string;
  kind: "IMAGE" | "VIDEO";
  endpoint: string;
  description: string;
  needsImage?: boolean;
  params: HFParam[];
  note?: string;
  docs: string;
};

export const HF_MODELS: HFModel[] = [
  {
    id: "soul-v2",
    name: "Soul V2",
    provider: "Higgsfield",
    kind: "IMAGE",
    endpoint: "higgsfield-ai/soul/v2/standard",
    description: "Fashion-grade photoreal text-to-image – posters, campaign visuals, thumbnails.",
    params: [
      { key: "aspect_ratio", label: "Aspect ratio", type: "select", options: ["9:16", "16:9", "4:3", "3:4", "1:1", "2:3", "3:2"], default: "1:1" },
      { key: "resolution", label: "Resolution", type: "select", options: ["720p", "1080p"], default: "720p" },
      { key: "batch_size", label: "Images", type: "select", options: [1, 4], default: 1 },
      { key: "enhance_prompt", label: "Enhance prompt", type: "boolean", default: false },
    ],
    docs: "https://docs.higgsfield.ai/docs/models/soul-2/generate.md",
  },
  {
    id: "kling-2.6-pro-t2v",
    name: "Kling 2.6 Pro · Text to video",
    provider: "Kling",
    kind: "VIDEO",
    endpoint: "kling-video/v2.6/pro/text-to-video",
    description: "Cinematic B-roll and vertical Reels/TikTok clips from a prompt, optional sound.",
    params: [
      { key: "aspect_ratio", label: "Aspect ratio", type: "select", options: ["16:9", "9:16", "1:1"], default: "9:16" },
      { key: "duration", label: "Duration (s)", type: "select", options: [5, 10], default: 5 },
      { key: "sound", label: "Sound", type: "select", options: ["on", "off"], default: "off" },
      { key: "cfg_scale", label: "Prompt adherence", type: "number", min: 0, max: 1, step: 0.05, default: 0.5 },
    ],
    docs: "https://docs.higgsfield.ai/docs/models/kling-2-6/pro-text-to-video.md",
  },
  {
    id: "kling-2.6-pro-i2v",
    name: "Kling 2.6 Pro · Image to video",
    provider: "Kling",
    kind: "VIDEO",
    endpoint: "kling-video/v2.6/pro/image-to-video",
    needsImage: true,
    description: "Animate a poster or photo into an animated background or Reel.",
    params: [
      { key: "aspect_ratio", label: "Aspect ratio", type: "select", options: ["16:9", "9:16", "1:1"], default: "9:16" },
      { key: "duration", label: "Duration (s)", type: "select", options: [5, 10], default: 5 },
      { key: "sound", label: "Sound", type: "select", options: ["on", "off"], default: "off" },
      { key: "cfg_scale", label: "Prompt adherence", type: "number", min: 0, max: 1, step: 0.05, default: 0.5 },
    ],
    docs: "https://docs.higgsfield.ai/docs/models/kling-2-6/pro-image-to-video.md",
  },
  {
    id: "hailuo-2.3-t2v",
    name: "Hailuo 2.3 · Text to video",
    provider: "MiniMax",
    kind: "VIDEO",
    endpoint: "minimax/hailuo-2.3/standard/text-to-video",
    description: "Fast motion-rich clips. Fixed 768p output (aspect ratio not configurable).",
    params: [
      { key: "duration", label: "Duration (s)", type: "select", options: [6, 10], default: 6 },
      { key: "prompt_optimizer", label: "Prompt optimizer", type: "boolean", default: true },
    ],
    note: "Output resolution is fixed at 768P by the model.",
    docs: "https://docs.higgsfield.ai/docs/models/hailuo-2-3/standard-text-to-video.md",
  },
  {
    id: "hailuo-2.3-i2v",
    name: "Hailuo 2.3 · Image to video",
    provider: "MiniMax",
    kind: "VIDEO",
    endpoint: "minimax/hailuo-2.3/standard/image-to-video",
    needsImage: true,
    description: "Bring a still to life – fixed 768p.",
    params: [
      { key: "duration", label: "Duration (s)", type: "select", options: [6, 10], default: 6 },
      { key: "prompt_optimizer", label: "Prompt optimizer", type: "boolean", default: true },
    ],
    note: "Output resolution is fixed at 768P by the model.",
    docs: "https://docs.higgsfield.ai/docs/models/hailuo-2-3/standard-image-to-video.md",
  },
];

export function hfModel(id: string): HFModel | undefined {
  return HF_MODELS.find((m) => m.id === id);
}

export const HF_TERMINAL = new Set(["COMPLETED", "FAILED", "NSFW", "CANCELED"]);
