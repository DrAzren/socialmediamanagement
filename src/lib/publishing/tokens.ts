import { db } from "../db";
import { decrypt, encrypt } from "../crypto";
import { adapterFor, PublishError, type ConnectedAccount, type TokenSet } from "../platforms/adapters";
import type { PlatformId } from "../platforms/meta";

export async function saveConnectedAccount(userId: string, acc: ConnectedAccount) {
  const account = await db.socialAccount.upsert({
    where: { platform_externalId: { platform: acc.platform, externalId: acc.externalId } },
    create: {
      userId,
      platform: acc.platform,
      externalId: acc.externalId,
      name: acc.name,
      username: acc.username ?? null,
      avatarUrl: acc.avatarUrl ?? null,
      accountType: acc.accountType ?? null,
      metadata: (acc.metadata ?? {}) as object,
      scopes: acc.token.scopes ?? [],
      status: "CONNECTED",
    },
    update: {
      userId,
      name: acc.name,
      username: acc.username ?? null,
      avatarUrl: acc.avatarUrl ?? null,
      accountType: acc.accountType ?? null,
      metadata: (acc.metadata ?? {}) as object,
      scopes: acc.token.scopes ?? [],
      status: "CONNECTED",
      lastError: null,
      connectedAt: new Date(),
    },
  });
  await storeToken(account.id, acc.token);
  return account;
}

export async function storeToken(accountId: string, t: TokenSet) {
  const data = {
    accessTokenEnc: encrypt(t.accessToken),
    refreshTokenEnc: t.refreshToken ? encrypt(t.refreshToken) : null,
    tokenType: t.tokenType ?? "bearer",
    expiresAt: t.expiresAt ?? null,
    refreshExpiresAt: t.refreshExpiresAt ?? null,
  };
  await db.socialToken.upsert({ where: { accountId }, create: { accountId, ...data }, update: data });
}

/**
 * Return a usable access token, refreshing it when it expires within `marginSec`.
 * Marks the account EXPIRED when the token can no longer be used.
 */
export async function getAccessToken(accountId: string, marginSec = 300): Promise<string> {
  const account = await db.socialAccount.findUnique({ where: { id: accountId }, include: { token: true } });
  if (!account?.token) throw new PublishError("Account has no stored token – reconnect it.", { authExpired: true });
  const t = account.token;
  const current: TokenSet = {
    accessToken: decrypt(t.accessTokenEnc),
    refreshToken: t.refreshTokenEnc ? decrypt(t.refreshTokenEnc) : null,
    expiresAt: t.expiresAt,
    refreshExpiresAt: t.refreshExpiresAt,
  };
  const expiringSoon = t.expiresAt && t.expiresAt.getTime() - Date.now() < marginSec * 1000;
  if (!expiringSoon) return current.accessToken;

  const adapter = adapterFor(account.platform as PlatformId);
  const stillValid = t.expiresAt && t.expiresAt.getTime() > Date.now();
  if (!adapter.refresh) {
    if (stillValid) return current.accessToken;
    await markExpired(accountId, "Access token expired");
    throw new PublishError("Access token expired – reconnect the account.", { authExpired: true });
  }
  try {
    const next = await adapter.refresh(current);
    await storeToken(accountId, { ...current, ...next });
    await db.socialAccount.update({ where: { id: accountId }, data: { status: "CONNECTED", lastError: null } });
    return next.accessToken;
  } catch (err) {
    if (stillValid) return current.accessToken;
    await markExpired(accountId, err instanceof Error ? err.message : String(err));
    throw err instanceof PublishError ? err : new PublishError(`Token refresh failed – reconnect the account.`, { authExpired: true });
  }
}

export async function markExpired(accountId: string, reason: string) {
  await db.socialAccount.update({ where: { id: accountId }, data: { status: "EXPIRED", lastError: reason.slice(0, 500) } });
}

/** Proactively refresh long-lived tokens (Instagram/Threads 60 days, TikTok 24h) before they lapse. */
export async function refreshExpiringTokens(): Promise<{ refreshed: number; failed: number }> {
  const soon = new Date(Date.now() + 7 * 86400 * 1000);
  const tokens = await db.socialToken.findMany({
    where: { expiresAt: { lt: soon }, account: { status: { in: ["CONNECTED", "ERROR"] } } },
    include: { account: true },
  });
  let refreshed = 0;
  let failed = 0;
  for (const t of tokens) {
    const adapter = adapterFor(t.account.platform as PlatformId);
    if (!adapter.refresh) continue;
    // Instagram/Threads long-lived tokens can only be refreshed once they are at least 24h old.
    if (Date.now() - t.updatedAt.getTime() < 24 * 3600 * 1000 && (t.account.platform === "INSTAGRAM" || t.account.platform === "THREADS")) continue;
    const margin = t.account.platform === "TIKTOK" || t.account.platform === "YOUTUBE" ? 2 * 3600 : 7 * 86400;
    if (t.expiresAt && t.expiresAt.getTime() - Date.now() > margin * 1000) continue;
    try {
      await getAccessToken(t.accountId, margin);
      refreshed++;
    } catch {
      failed++;
    }
  }
  return { refreshed, failed };
}
