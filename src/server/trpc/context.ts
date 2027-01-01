import { type inferAsyncReturnType } from "@trpc/server";
import { type CreateNextContextOptions } from "@trpc/server/adapters/next";
import { type Session } from "next-auth";

import { getServerAuthSession } from "../common/get-server-auth-session";
import { prisma } from "../db/client";

type CreateContextOptions = {
  session: Session | null;
  revalidate?: (path: string) => Promise<void>;
  headers?: {
    authorization: string | undefined;
  };
};

/** Use this helper for:
 * - testing, so we dont have to mock Next.js' req/res
 * - trpc's `createSSGHelpers` where we don't have req/res
 * @see https://create.t3.gg/en/usage/trpc#-servertrpccontextts
 **/
export const createContextInner = async (opts: CreateContextOptions) => {
  return { ...opts, prisma };
};

/**
 * This is the actual context you'll use in your router
 * @link https://trpc.io/docs/context
 **/
type NextReqResContext = Pick<CreateNextContextOptions, "req" | "res">;

export async function createContext(
  opts: CreateNextContextOptions
): Promise<Awaited<ReturnType<typeof createContextInner>>>;
export async function createContext(
  opts: NextReqResContext
): Promise<Awaited<ReturnType<typeof createContextInner>>>;
export async function createContext(opts: NextReqResContext) {
  const { req, res } = opts;

  // Get the session from the server using the unstable_getServerSession wrapper function
  const session = await getServerAuthSession({ req, res });

  const headers = {
    authorization: req.headers.authorization,
  };

  return createContextInner({
    session,
    headers,
    revalidate: typeof res.revalidate === "function" ? (path) => res.revalidate(path) : undefined,
  });
}

export type Context = inferAsyncReturnType<typeof createContext>;
