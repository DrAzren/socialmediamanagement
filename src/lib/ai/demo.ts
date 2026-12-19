import { parseHashtags, truncate } from "../platforms/format";
import { PLATFORM_META, type PlatformId } from "../platforms/meta";
import type { AIRequest } from "./generate";
import type { AIResult, AIVariant } from "./shared";

/**
 * OFFLINE TEMPLATE MODE – used only when no ANTHROPIC_API_KEY is configured.
 * This is deterministic string templating, not AI, and the UI labels it as such.
 */
const HOOKS: Record<string, string[]> = {
  PROFESSIONAL: ["Here's what most people miss about", "A practical look at", "Three things I've learned about"],
  EDUCATIONAL: ["Did you know this about", "Let's break down", "A quick lesson on"],
  EMOTIONAL: ["This one is close to my heart:", "Nobody talks about how it feels when", "If you've ever struggled with"],
  STORYTELLING: ["A year ago, I didn't understand", "Let me tell you a story about", "It started with a simple question about"],
  CASUAL: ["Okay real talk about", "Quick thoughts on", "Can we talk about"],
  HUMOROUS: ["Me pretending I have my life together, but", "Nobody: … Me: thinking about", "Plot twist:"],
  MOTIVATIONAL: ["Your reminder today:", "Small steps still count when it comes to", "You are closer than you think to"],
  PERSUASIVE: ["Stop scrolling if you care about", "Here's why you should rethink", "The simplest change you can make today:"],
};

const HOOKS_MS: Record<string, string[]> = {
  PROFESSIONAL: ["Ini yang ramai terlepas pandang tentang", "Pandangan praktikal tentang", "Tiga perkara yang saya belajar tentang"],
  EDUCATIONAL: ["Tahukah anda tentang", "Jom fahamkan", "Pelajaran ringkas tentang"],
  EMOTIONAL: ["Topik ini sangat dekat di hati saya:", "Jarang orang cakap bagaimana rasanya bila", "Kalau anda pernah bergelut dengan"],
  STORYTELLING: ["Setahun lalu, saya tak faham tentang", "Biar saya kongsi kisah tentang", "Semuanya bermula dengan satu soalan tentang"],
  CASUAL: ["Jujurnya, tentang", "Sedikit pandangan tentang", "Boleh kita sembang tentang"],
  HUMOROUS: ["Saya berlagak semua okay, tapi", "Tiada siapa: … Saya: fikir tentang", "Plot twist:"],
  MOTIVATIONAL: ["Peringatan untuk anda hari ini:", "Langkah kecil tetap bermakna dalam", "Anda lebih dekat daripada yang anda sangka dengan"],
  PERSUASIVE: ["Berhenti scroll kalau anda peduli tentang", "Ini sebab anda perlu fikir semula tentang", "Perubahan paling mudah hari ini:"],
};
const CTAS_MS = ["Simpan post ini dan kongsi dengan seseorang yang memerlukannya.", "Apa pendapat anda? Kongsi di ruangan komen.", "Follow untuk lebih banyak perkongsian seperti ini."];

const CTAS = ["Save this for later and share it with someone who needs it.", "What's your take? Tell me in the comments.", "Follow for more like this."];

export function demoGenerate(req: AIRequest, platforms: PlatformId[]): Omit<AIResult, "generationId"> {
  const subject = (req.topic || req.text || "today's topic").trim();
  const short = truncate(subject.replace(/\s+/g, " "), 90);
  const ms = req.language === "ms";
  const hooks = (ms ? HOOKS_MS : HOOKS)[req.tone] ?? HOOKS.PROFESSIONAL;
  const ctas = ms ? CTAS_MS : CTAS;
  const words = subject.toLowerCase().match(/[a-z\u00C0-\u024F]{4,}/g) ?? [];
  const baseTags = parseHashtags([...new Set(words)].slice(0, 6).join(" "));
  const tags = baseTags.length ? baseTags : ["#azren", "#contentcreator"];

  const variants: AIVariant[] = platforms.map((p, i) => {
    const meta = PLATFORM_META[p];
    const hook = `${hooks[i % hooks.length]} ${short.charAt(0).toLowerCase()}${short.slice(1)}`;
    const cta = ctas[i % ctas.length];
    let caption = "";
    if (["rewrite", "shorten", "expand", "adapt"].includes(req.action) && req.text) {
      caption = req.action === "shorten" ? truncate(req.text, Math.max(80, Math.round(req.text.length * 0.6))) : req.text;
    } else if (!["hashtags", "youtube_title", "hook", "cta"].includes(req.action)) {
      caption = req.text && req.text.trim() !== subject ? `${hook}\n\n${req.text.trim()}\n\n${cta}` : `${hook}\n\n${cta}`;
    }
    if (p === "THREADS") caption = truncate(caption, 440);
    if (p === "TIKTOK") caption = truncate(caption, 250);
    return {
      platform: p,
      title: p === "YOUTUBE" || req.action === "youtube_title" ? truncate(short, 95) : "",
      caption,
      description: p === "YOUTUBE" ? `${hook}\n\n${req.text?.trim() || subject}\n\n${cta}` : "",
      hashtags: tags.slice(0, meta.hashtagMax ? Math.min(meta.hashtagMax, 5) : 5),
      hook,
      cta,
    };
  });
  return {
    variants,
    notes: "Offline template mode – this text was produced by simple templates, not AI. Add ANTHROPIC_API_KEY to enable real AI writing.",
    demo: true,
    costUsd: 0,
    model: "offline-template",
  };
}
