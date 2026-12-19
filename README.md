# AZREN Social Hub

**Your personal social media command center.** A single-admin platform to write once, tailor per platform, preview, schedule (Malaysia time) and publish to Facebook, Instagram, Threads, YouTube and TikTok through their official APIs, with honest handling of everything those APIs don't allow.

- **Stack:** Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS v4 · Framer Motion · Radix/shadcn-style UI · Recharts · TanStack Query · PostgreSQL + Prisma 7 · Claude API (captions) · Higgsfield API (visuals)
- **Timezone:** every date in the UI is Asia/Kuala_Lumpur (UTC+8). Everything is stored in UTC.

---

## What it does

| Area | Highlights |
|---|---|
| **Dashboard** | KPIs (published / scheduled / drafts / failed / accounts), upcoming schedule, activity, weekly and monthly charts, filters by date range, platform, content type and status. |
| **Universal composer** | Drag-and-drop media (images, carousels, one video), master content plus a synced-or-customised editor per platform, title / caption / description / hashtags / CTA / location / first comment, live character and hashtag counters computed from the *exact* text that will be sent, media / duration / aspect / size validation, live previews for every platform. |
| **AI caption assistant** | Captions, descriptions, hashtags, YouTube titles, SEO descriptions, hooks, CTAs, rewrite / shorten / expand, Malay ↔ English, adapt per platform. 8 tones, saved writing styles. A cost estimate is shown **before** each call and a monthly cap is enforced on the server. |
| **Thumbnail Studio** | Templates (YouTube 16:9, IG Feed 4:5, IG Reels / TikTok 9:16, Facebook 1:1 and 16:9), video frame extraction, text overlays, subtitles, handle and logo layers, crop / zoom / pan, multi-size export as JPEG under platform size limits. |
| **Calendar** | Month / week / day / agenda, drag-and-drop to reschedule (or drag a draft onto a day), quick-create on any day, platform colours and status labels, quick view with duplicate / unschedule / delete. |
| **Publishing engine** | Postgres-backed job queue (`FOR UPDATE SKIP LOCKED`), per-target status, duplicate-publish guards, retries with backoff, rate-limit handling, token refresh, status polling for async uploads, full publishing log, failure notifications with retry. |
| **AI Creative Studio** | Higgsfield image / video generation (B-roll, posters, animated backgrounds, Reels/TikTok, thumbnails): free price quote first, then explicit "Generate for $X" confirmation; monthly budget; webhook + polling; outputs copied to your storage (Higgsfield deletes them after 7 days). |
| **Media Library** | Categories (Videos, Images, Posters, Thumbnails, Reels, Educational, Personal Branding, Mental Health Awareness), grid/list, search, filter, sort, tags, rename, delete, file info, reuse in the composer. |
| **Repurposing** | One long video → TikTok, Reel, Facebook video, YouTube Short (trimmed and reframed with ffmpeg), Threads summary and Facebook educational post, each with its own caption. All created as drafts that **must be approved** before they can be scheduled. |
| **Analytics** | Per-platform totals, posting frequency, monthly comparison, best posts, full history, CSV export. Metrics a platform did not report are shown as **—** / `N/A`, never as 0. |
| **Social accounts** | OAuth connect / reconnect / disconnect / remove, test connection, token expiry, granted scopes, per-platform requirements and setup instructions. |

### Platform reality check (what is and isn't possible)

| Platform | Publishing | Notes |
|---|---|---|
| Facebook **personal profile** | ❌ No API (Meta removed `publish_actions` in 2018) | AZREN creates a **manual task**: download media, copy the caption and first comment, then "I posted it" with the live URL. |
| Facebook **Page** | ✅ Graph API | `pages_manage_posts` etc. need Meta App Review (Advanced Access) and usually Business Verification. Videos use Facebook's auto-generated thumbnail; change it in Meta Business Suite (AZREN warns you instead of claiming a custom thumbnail). |
| Instagram | ✅ Professional (Business/Creator) accounts only | Personal accounts cannot publish via API. Media must be on a public HTTPS URL. Reels cover = image URL or frame offset. 100 API posts / 24 h. |
| Threads | ✅ Threads API | One topic tag per post. First comment is posted as a reply. No custom video thumbnails. 250 posts / 24 h. |
| YouTube | ✅ Data API v3 resumable upload | Unverified Google projects can only upload **private** videos until Google's audit. Custom thumbnails need a verified channel. ~1,600 quota units per upload (10,000 / day default). |
| TikTok | ✅ Direct Post and Upload as Draft | Unaudited apps can only Direct Post as `SELF_ONLY` (private). Privacy level must be picked from the creator's options. Cover = a frame of the video (timestamp). Drafts land in the TikTok inbox to finish in the app (tracked as a manual step). |

AZREN **never** reports a post as published unless the platform returned a post id. Unconfirmed uploads stay *Processing* or become a manual task.

---

## Getting started (local)

Requirements: Node.js 20+, PostgreSQL 14+, and optionally `ffmpeg` (needed for video probing, frame extraction and repurposing).

```bash
npm install
```

```bash
cp .env.example .env
```

Fill in `DATABASE_URL`, `SESSION_SECRET`, `ENCRYPTION_KEY` and `CRON_SECRET` (`openssl rand -base64 32` for each secret).

```bash
npx prisma migrate deploy
```

```bash
npm run dev
```

Open http://localhost:3000. The first visit goes to **/setup** to create the single admin account (set `SETUP_TOKEN` to protect this screen on a public deployment). After that, only `/login` is available.

Run the publishing worker in a second terminal (or use the cron endpoint, see Deployment):

```bash
npm run worker
```

### Demo mode

With no platform / AI / Higgsfield credentials the app is fully usable for planning and is clearly labelled:

- A **"Demo mode · setup required"** chip appears in the top bar.
- Social Accounts and Settings → Integrations show exactly which env vars and redirect URIs are needed.
- The AI assistant uses **offline templates** labelled "not AI", at $0.
- AI Creative Studio shows a setup panel and **never fakes results**.
- Publishing to an unconnected platform becomes a manual task. It is not a fake success.

---

## Integrations

Add credentials to `.env` (or your host's environment settings) and restart. OAuth redirect URIs are `APP_URL/api/oauth/<slug>/callback`, where `<slug>` is `facebook`, `instagram`, `threads`, `youtube` or `tiktok`. Settings → Integrations lists the exact URLs.

| Integration | Env vars | Where |
|---|---|---|
| Facebook Pages | `META_APP_ID`, `META_APP_SECRET` | developers.facebook.com → app with *Facebook Login for Business* |
| Instagram | `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET` | Meta app → *Instagram API with Instagram Login* |
| Threads | `THREADS_APP_ID`, `THREADS_APP_SECRET` | Meta app → *Threads API* use case |
| YouTube | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google Cloud Console → enable YouTube Data API v3 → OAuth client (Web) |
| TikTok | `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` | developers.tiktok.com → Login Kit + Content Posting API |
| Claude AI | `ANTHROPIC_API_KEY`, `AI_MODEL` (default `claude-opus-5-5`) | console.anthropic.com. Billed per token. Requests enable server-side model fallbacks if a request is declined. |
| Higgsfield | `HIGGSFIELD_API_KEY_ID`, `HIGGSFIELD_API_KEY_SECRET`, `HIGGSFIELD_WEBHOOK_SECRET` | Higgsfield API console. **API usage is billed from an API balance, separate from a Higgsfield app subscription.** Webhook URL: `APP_URL/api/webhooks/higgsfield`. |
| Storage | `STORAGE_DRIVER=supabase`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_BUCKET` | Create a **private** bucket. Platforms fetch media through short-lived signed URLs. |

### Costs and confirmations

- **Claude captions:** the estimated cost is shown before every request; the server refuses calls beyond the monthly cap (Settings → Budgets). Actual cost is recorded per generation.
- **Higgsfield:** "Get price" calls Higgsfield's free estimate endpoint, then a confirmation dialog shows the exact amount. The server re-checks the price and the monthly budget before submitting. Failed or blocked generations are not charged.
- **Platform APIs** are free but rate-limited; the engine backs off and retries automatically.

---

## Deployment

### Vercel + managed Postgres + Supabase Storage

1. Create a Postgres database (Neon, Supabase, Vercel Postgres…), set `DATABASE_URL`.
2. Set every variable from `.env.example` in Vercel (Production). Set `APP_URL` to your HTTPS domain and `STORAGE_DRIVER=supabase` (Vercel's filesystem is ephemeral).
3. Build command: `npm run build`. Run migrations once with `npx prisma migrate deploy` (locally against the production DB, or in CI).
4. `vercel.json` registers two crons: `/api/cron/publish` every minute and `/api/cron/maintenance` hourly (token refresh, analytics sync, cleanup). Vercel automatically sends `Authorization: Bearer $CRON_SECRET`. Per-minute crons need a Pro plan. On Hobby, call `/api/cron/publish` every minute from an external scheduler (cron-job.org, GitHub Actions) with the same header, or run the worker on a small VM.
5. Add the production redirect URIs to every platform app.

### Self-hosted (VM / Docker)

Run `npm run build && npm start` behind HTTPS, plus `npm run worker` as a second process (systemd, pm2 or a separate container). Several workers can run safely: jobs are claimed with `FOR UPDATE SKIP LOCKED`, and publish targets are claimed atomically before any API call.

---

## Security

- Single admin, bcrypt password hash, signed HTTP-only `SameSite=Lax` session cookie, login rate limit (10 attempts / 15 min per IP).
- CSRF: every mutating API request must come from the app's own origin.
- OAuth with `state` on every flow, plus PKCE for Google. Access and refresh tokens are **AES-256-GCM encrypted** at rest (`ENCRYPTION_KEY`). Social passwords are never seen or stored.
- All third-party calls are server-side. No secret is ever sent to the browser.
- zod validation on every API input; uploads are checked by size, MIME type and real content (magic bytes / ffprobe).
- Signed, expiring upload and public-media URLs; Higgsfield webhooks verified with Standard Webhooks signatures.
- Security headers (HSTS, frame-deny, nosniff, referrer and permissions policy); the app is `noindex`.

### Backups

- **Database:** enable your provider's automated daily backups + point-in-time recovery (Neon / Supabase / RDS). For self-hosted Postgres, run a nightly `pg_dump -Fc "$DATABASE_URL" > azren-$(date +%F).dump` and copy it off-site; test a restore monthly with `pg_restore`.
- **Media:** Supabase Storage is durable. Optionally mirror the bucket to another provider weekly. For local storage, back up `LOCAL_STORAGE_DIR` with the database dump.
- **Secrets:** keep `ENCRYPTION_KEY` in a password manager. Without it, stored OAuth tokens cannot be decrypted (accounts would only need reconnecting; no content is lost).

---

## Development

```bash
npm run typecheck
```

```bash
npm run lint
```

```bash
npm test
```

`npm test` runs unit tests (formatting, validation, encryption, MYT time, offline templates), adapter tests with a mocked platform API, and publishing-engine integration tests against `DATABASE_URL` (a throw-away user is created and removed).

### Project layout

```
prisma/                 schema + migrations
scripts/worker.ts       background worker (publishing, status checks, Higgsfield polling, tokens, analytics)
src/proxy.ts            auth gate for pages and API routes
src/app/(app)/          dashboard, create, calendar, posts, drafts, media, thumbnails, studio, repurpose, analytics, accounts, settings
src/app/api/            route handlers (all wrapped by lib/api.ts: auth, CSRF, rate limits, error mapping)
src/lib/platforms/      platform metadata, text composition, validation, adapters/ (one file per platform)
src/lib/publishing/     engine (queue, locking, retries) and token refresh
src/lib/ai/             Claude caption generation, cost estimation, offline templates
src/lib/higgsfield/     model catalog, quotes, generation, polling, asset import
src/components/         UI (shell, composer, calendar, thumbnails, studio, …)
tests/                  vitest suites
```

**Adding a platform:** implement `PlatformAdapter` (`src/lib/platforms/adapters/types.ts`), register it in `adapters/index.ts`, add its metadata to `platforms/meta.ts` and a value to the `Platform` enum in the Prisma schema.
