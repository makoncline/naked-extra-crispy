import { createClient } from "@libsql/client";
import { expect, test } from "@playwright/test";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { PrismaClient } from "@prisma/client";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { authAdapter } from "../../src/server/authAdapter";

test("Google account linking ignores extra fields and restores the same user from the session", async () => {
  const dir = mkdtempSync(join(tmpdir(), "auth-link-"));
  const url = `file:${join(dir, "auth.db")}`;
  const db = createClient({ url });
  const prisma = new PrismaClient({ adapter: new PrismaLibSql({ url }) });
  try {
    await db.executeMultiple(readFileSync("prisma/migrations/20240420171055_init_sqlite/migration.sql", "utf8"));
    const adapter = authAdapter(prisma);
    const user = await adapter.createUser!({ email: "reviewer@example.com", emailVerified: null });
    const identity = { provider: "google", providerAccountId: "google-reviewer" };
    const account = {
      ...identity,
      userId: user.id,
      type: "oauth" as const,
      access_token: "access",
      refresh_token: "refresh",
      expires_at: 1_900_000_000,
      token_type: "Bearer",
      scope: "openid email profile",
      id_token: "id-token",
      session_state: "state",
    };
    const response = { ...account, refresh_token_expires_in: 604800, unexpected_field: "ignored" };

    await adapter.linkAccount(response);
    await expect(adapter.linkAccount(response)).rejects.toMatchObject({ code: "P2002" });
    expect(await prisma.account.findMany()).toEqual([{ id: expect.any(String), ...account }]);
    expect(await adapter.getUserByAccount!(identity)).toEqual(user);

    const session = await adapter.createSession!({
      userId: user.id,
      sessionToken: "reviewer-session",
      expires: new Date(Date.now() + 3_600_000),
    });
    expect(await adapter.getSessionAndUser!(session.sessionToken)).toEqual({ user, session });

    const online = await adapter.createUser!({ email: "online@example.com", emailVerified: null });
    await adapter.linkAccount({
      userId: online.id, provider: "google", providerAccountId: "online-reviewer",
      type: "oauth", access_token: "online", scope: "openid email profile",
    });
    expect(await prisma.account.findFirstOrThrow({ where: { userId: online.id } })).toMatchObject({
      access_token: "online", refresh_token: null, session_state: null,
    });
  } finally {
    await prisma.$disconnect();
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
