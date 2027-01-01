import { PrismaAdapter } from "@next-auth/prisma-adapter";
import type { PrismaClient } from "@prisma/client";
import type { AdapterAccount } from "next-auth/adapters";

export function authAdapter(prisma: PrismaClient) {
  const adapter = PrismaAdapter(prisma);

  return {
    ...adapter,
    linkAccount(account: AdapterAccount) {
      // Providers can return token fields that the Prisma Account model rejects.
      return adapter.linkAccount!({
        userId: account.userId,
        type: account.type,
        provider: account.provider,
        providerAccountId: account.providerAccountId,
        access_token: account.access_token,
        refresh_token: account.refresh_token,
        token_type: account.token_type,
        expires_at: account.expires_at,
        scope: account.scope,
        id_token: account.id_token,
        session_state: account.session_state,
      });
    },
  };
}
