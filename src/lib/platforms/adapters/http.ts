import { PublishError } from "./types";

export type HttpOpts = {
  method?: string;
  headers?: Record<string, string>;
  query?: Record<string, string | number | boolean | undefined | null>;
  json?: unknown;
  form?: Record<string, string | number | boolean | undefined | null>;
  body?: BodyInit;
  timeoutMs?: number;
};

export function withQuery(url: string, query?: HttpOpts["query"]): string {
  if (!query) return url;
  const u = new URL(url);
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null) u.searchParams.set(k, String(v));
  return u.toString();
}

export async function http(url: string, opts: HttpOpts = {}): Promise<Response> {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  let body: BodyInit | undefined = opts.body;
  if (opts.json !== undefined) {
    headers["content-type"] = headers["content-type"] ?? "application/json; charset=UTF-8";
    body = JSON.stringify(opts.json);
  } else if (opts.form) {
    const f = new URLSearchParams();
    for (const [k, v] of Object.entries(opts.form)) if (v !== undefined && v !== null) f.set(k, String(v));
    headers["content-type"] = "application/x-www-form-urlencoded";
    body = f;
  }
  try {
    return await fetch(withQuery(url, opts.query), {
      method: opts.method ?? (body ? "POST" : "GET"),
      headers,
      body,
      signal: AbortSignal.timeout(opts.timeoutMs ?? 60_000),
    });
  } catch (err) {
    throw new PublishError(`Network error calling ${new URL(url).host}: ${err instanceof Error ? err.message : String(err)}`, { retryable: true });
  }
}

export async function readJson(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return { raw: text.slice(0, 2000) };
  }
}

export function retryAfter(res: Response): number | undefined {
  const h = res.headers.get("retry-after");
  if (!h) return undefined;
  const n = Number(h);
  if (Number.isFinite(n)) return n;
  const d = Date.parse(h);
  return Number.isFinite(d) ? Math.max(1, Math.round((d - Date.now()) / 1000)) : undefined;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
