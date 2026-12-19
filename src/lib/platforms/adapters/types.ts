import type { PlatformId } from "../meta";

export type TokenSet = {
  accessToken: string;
  refreshToken?: string | null;
  expiresAt?: Date | null;
  refreshExpiresAt?: Date | null;
  tokenType?: string;
  scopes?: string[];
};

export type ConnectedAccount = {
  platform: PlatformId;
  externalId: string;
  name: string;
  username?: string | null;
  avatarUrl?: string | null;
  accountType?: string | null;
  metadata?: Record<string, unknown>;
  token: TokenSet;
};

export type PublishMedia = {
  id: string;
  type: "IMAGE" | "VIDEO";
  mimeType: string;
  sizeBytes: number;
  width?: number | null;
  height?: number | null;
  durationSec?: number | null;
  storageKey: string;
  /** Public HTTPS URL a platform can download (signed, time-limited) */
  publicUrl: () => Promise<string>;
  readRange: (start: number, end: number) => Promise<Buffer>;
};

export type PublishContext = {
  postPlatformId: string;
  platform: PlatformId;
  account: { id: string; externalId: string; accountType?: string | null; metadata?: Record<string, unknown> | null };
  accessToken: string;
  contentType: "TEXT" | "IMAGE" | "CAROUSEL" | "VIDEO" | "SHORT_VIDEO";
  text: string;
  title?: string | null;
  description?: string | null;
  hashtags: string[];
  firstComment?: string | null;
  location?: string | null;
  settings: Record<string, unknown>;
  media: PublishMedia[];
  thumbnail?: { mimeType: string; get: () => Promise<Buffer>; publicUrl: () => Promise<string> } | null;
  /** Adapter-owned state persisted between steps (container ids etc.) */
  state: Record<string, unknown>;
  /** Persist intermediate state immediately (protects against duplicate posts if the worker crashes mid-flow) */
  saveState: (state: Record<string, unknown>) => Promise<void>;
  log: (message: string, data?: unknown) => Promise<void>;
};

export type PublishResult =
  | { kind: "published"; externalId: string; url?: string | null; raw?: unknown; warnings?: string[] }
  /** Platform accepted the upload but is still processing – check again later. */
  | { kind: "processing"; state: Record<string, unknown>; checkAfterSec: number; raw?: unknown; message?: string }
  /** Content was delivered but a human must finish it (e.g. TikTok inbox draft). */
  | { kind: "manual"; instructions: string; externalId?: string; raw?: unknown };

export type MetricsResult = {
  views?: number | null;
  impressions?: number | null;
  reach?: number | null;
  likes?: number | null;
  comments?: number | null;
  shares?: number | null;
  saves?: number | null;
  clicks?: number | null;
  watchTimeSec?: number | null;
  raw?: unknown;
};

export class PublishError extends Error {
  retryable: boolean;
  rateLimited: boolean;
  authExpired: boolean;
  retryAfterSec?: number;
  raw?: unknown;
  constructor(
    message: string,
    opts: { retryable?: boolean; rateLimited?: boolean; authExpired?: boolean; retryAfterSec?: number; raw?: unknown } = {},
  ) {
    super(message);
    this.retryable = opts.retryable ?? false;
    this.rateLimited = opts.rateLimited ?? false;
    this.authExpired = opts.authExpired ?? false;
    this.retryAfterSec = opts.retryAfterSec;
    this.raw = opts.raw;
  }
}

export interface PlatformAdapter {
  platform: PlatformId;
  /** True when the app credentials (client id / secret) for this platform are configured */
  isConfigured(): boolean;
  /** One OAuth flow may yield several accounts (e.g. multiple Facebook Pages) */
  authUrl?(args: { state: string; redirectUri: string; codeChallenge: string }): string;
  usesPkce?: boolean;
  exchangeCode?(args: { code: string; redirectUri: string; codeVerifier: string }): Promise<ConnectedAccount[]>;
  refresh?(token: TokenSet): Promise<TokenSet>;
  /** Returns details on success, throws on failure */
  test?(args: { accessToken: string; externalId: string }): Promise<Record<string, unknown>>;
  publish(ctx: PublishContext): Promise<PublishResult>;
  checkStatus?(ctx: PublishContext): Promise<PublishResult>;
  metrics?(args: { accessToken: string; externalId: string; postId: string; account: PublishContext["account"] }): Promise<MetricsResult>;
}
