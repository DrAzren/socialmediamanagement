/**
 * Server-only environment access. Never import from client components.
 * Every integration is optional: if its credentials are missing the app
 * shows a clearly-labelled setup screen / demo mode instead of faking results.
 */

function v(name: string): string | undefined {
  const value = process.env[name];
  return value && value.trim() !== "" ? value.trim() : undefined;
}

export const env = {
  appUrl: (v("APP_URL") ?? "http://localhost:3000").replace(/\/$/, ""),
  sessionSecret: v("SESSION_SECRET"),
  encryptionKey: v("ENCRYPTION_KEY"),
  cronSecret: v("CRON_SECRET"),
  setupToken: v("SETUP_TOKEN"),
  isProd: process.env.NODE_ENV === "production",

  storageDriver: (v("STORAGE_DRIVER") ?? "local") as "local" | "supabase",
  localStorageDir: v("LOCAL_STORAGE_DIR") ?? "./storage",
  supabaseUrl: v("SUPABASE_URL"),
  supabaseServiceKey: v("SUPABASE_SERVICE_ROLE_KEY"),
  supabaseBucket: v("SUPABASE_BUCKET") ?? "azren-media",

  meta: { appId: v("META_APP_ID"), appSecret: v("META_APP_SECRET"), graphVersion: v("META_GRAPH_VERSION") ?? "v23.0" },
  instagram: { appId: v("INSTAGRAM_APP_ID"), appSecret: v("INSTAGRAM_APP_SECRET") },
  threads: { appId: v("THREADS_APP_ID"), appSecret: v("THREADS_APP_SECRET") },
  google: { clientId: v("GOOGLE_CLIENT_ID"), clientSecret: v("GOOGLE_CLIENT_SECRET") },
  tiktok: { clientKey: v("TIKTOK_CLIENT_KEY"), clientSecret: v("TIKTOK_CLIENT_SECRET") },

  anthropicKey: v("ANTHROPIC_API_KEY"),
  aiModel: v("AI_MODEL") ?? "claude-opus-5-5",

  higgsfieldKeyId: v("HIGGSFIELD_API_KEY_ID"),
  higgsfieldKeySecret: v("HIGGSFIELD_API_KEY_SECRET"),
  higgsfieldWebhookSecret: v("HIGGSFIELD_WEBHOOK_SECRET"),
};

export function requireSecret(name: "sessionSecret" | "encryptionKey"): string {
  const value = env[name];
  if (!value) {
    throw new Error(
      `${name === "sessionSecret" ? "SESSION_SECRET" : "ENCRYPTION_KEY"} is not configured. Generate one with: openssl rand -base64 32`,
    );
  }
  return value;
}

export function integrationStatus() {
  return {
    facebook: Boolean(env.meta.appId && env.meta.appSecret),
    instagram: Boolean(env.instagram.appId && env.instagram.appSecret),
    threads: Boolean(env.threads.appId && env.threads.appSecret),
    youtube: Boolean(env.google.clientId && env.google.clientSecret),
    tiktok: Boolean(env.tiktok.clientKey && env.tiktok.clientSecret),
    anthropic: Boolean(env.anthropicKey),
    higgsfield: Boolean(env.higgsfieldKeyId && env.higgsfieldKeySecret),
    higgsfieldWebhook: Boolean(env.higgsfieldWebhookSecret),
    storage: env.storageDriver === "supabase" ? Boolean(env.supabaseUrl && env.supabaseServiceKey) : true,
    storageDriver: env.storageDriver,
    publicUrlReachable: !/localhost|127\.0\.0\.1/.test(env.appUrl),
    cron: Boolean(env.cronSecret),
  };
}
