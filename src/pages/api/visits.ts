import { isbot } from "isbot";
import type { NextApiRequest, NextApiResponse } from "next";
import { visitEvent } from "@/lib/guideVisit";
import { getServerAuthSession } from "@/server/common/get-server-auth-session";
import { prisma } from "@/server/db/client";
import { siteConfig } from "@/siteConfig";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).end();
  if (process.env.VERCEL_ENV === "preview") return res.status(204).end();
  if (req.headers["sec-fetch-site"] !== "same-origin") return res.status(403).end();
  if (isbot(req.headers["user-agent"])) return res.status(204).end();
  const input = visitEvent.safeParse(req.body);
  if (!input.success) return res.status(400).end();

  const session = await getServerAuthSession({ req, res });
  if (siteConfig.adminUserIds.includes(session?.user?.id ?? "")) return res.status(204).end();
  const { id, event, campaign, landing } = input.data;
  if ((event === "formView" || event === "photo") && !session?.user) return res.status(403).end();

  const now = new Date();
  const step = event === "visit" ? {} : { [event]: now };
  const started = event === "formView" ? { ratingStart: now } : {};
  await prisma.guideVisit.upsert({
    where: { id },
    create: { id, campaign, landing, ...started, ...step },
    update: { ...started, ...step },
  });
  res.status(204).end();
}

export const config = { api: { bodyParser: { sizeLimit: "1kb" } } };
