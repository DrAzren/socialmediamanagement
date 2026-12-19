import { http, readJson, retryAfter, type HttpOpts } from "./http";
import { PublishError } from "./types";

type GraphError = { message?: string; type?: string; code?: number; error_subcode?: number; is_transient?: boolean; error_user_msg?: string; error_user_title?: string };

const RATE_LIMIT_CODES = new Set([4, 17, 32, 613, 80001, 80002, 80003, 80004, 80005, 80006, 80008, 80009, 80014]);

/** Call a Meta Graph-style API (Facebook, Instagram, Threads) and normalise errors. */
export async function graph<T = Record<string, unknown>>(url: string, opts: HttpOpts = {}): Promise<T> {
  const res = await http(url, opts);
  const body = await readJson(res);
  if (res.ok && !body.error) return body as T;
  const e = (body.error ?? {}) as GraphError;
  const msg = e.error_user_msg || e.message || `HTTP ${res.status}`;
  const code = e.code ?? 0;
  if (code === 190 || code === 102 || res.status === 401) {
    throw new PublishError(`Access token expired or revoked – reconnect the account. (${msg})`, { authExpired: true, raw: body });
  }
  if (RATE_LIMIT_CODES.has(code) || res.status === 429) {
    throw new PublishError(`Rate limited by platform: ${msg}`, { retryable: true, rateLimited: true, retryAfterSec: retryAfter(res) ?? 15 * 60, raw: body });
  }
  if (code === 10 || code === 200 || (code >= 200 && code < 300)) {
    throw new PublishError(`Missing permission: ${msg}`, { raw: body });
  }
  const transient = e.is_transient || code === 1 || code === 2 || res.status >= 500;
  throw new PublishError(`${e.error_user_title ? `${e.error_user_title}: ` : ""}${msg}`, { retryable: Boolean(transient), raw: body });
}
