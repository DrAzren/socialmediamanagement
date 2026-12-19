import { db } from "@/lib/db";
import { json, route } from "@/lib/api";
import { integrationStatus } from "@/lib/env";

export const GET = route(async (_req, { user }) => {
  const accounts = await db.socialAccount.findMany({ where: { userId: user.id }, include: { token: { select: { expiresAt: true, refreshExpiresAt: true, updatedAt: true, refreshTokenEnc: true } } }, orderBy: [{ platform: "asc" }, { name: "asc" }] });
  return json({
    integrations: integrationStatus(),
    items: accounts.map((a) => ({
      id: a.id,
      platform: a.platform,
      externalId: a.externalId,
      name: a.name,
      username: a.username,
      avatarUrl: a.avatarUrl,
      accountType: a.accountType,
      status: a.status,
      scopes: a.scopes,
      metadata: a.metadata,
      lastTestedAt: a.lastTestedAt?.toISOString() ?? null,
      lastError: a.lastError,
      connectedAt: a.connectedAt.toISOString(),
      token: a.token ? { expiresAt: a.token.expiresAt?.toISOString() ?? null, refreshExpiresAt: a.token.refreshExpiresAt?.toISOString() ?? null, refreshable: Boolean(a.token.refreshTokenEnc) || ["INSTAGRAM", "THREADS"].includes(a.platform), updatedAt: a.token.updatedAt.toISOString() } : null,
    })),
  });
});
