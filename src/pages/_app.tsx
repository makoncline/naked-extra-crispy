import { useEffect } from "react";
import { useRouter } from "next/router";
import { trackVisit } from "@/lib/guideVisit";
import { type AppType } from "next/app";
import { type Session } from "next-auth";
import { SessionProvider } from "next-auth/react";
import "@fontsource/anton/latin-400.css";
import "@fontsource-variable/archivo";
import "../styles/globals.css";
import "../styles/guide.css";
import { trpc } from "../utils/trpc";
import { DefaultSeo } from "../components/Seo";
import { siteConfig } from "../siteConfig";
import { env } from "../env/client.mjs";
import { TooltipProvider } from "@/components/ui/tooltip";

const MyApp: AppType<{ session: Session | null }> = ({
  Component,
  pageProps: { session, ...pageProps },
}) => {
  const { isReady, pathname, query: { id, c, utm_campaign } } = useRouter();
  const hasId = "id" in pageProps;
  useEffect(() => {
    if (!isReady || ["/404", "/500", "/_error"].includes(pathname)) return;
    if ((pathname === "/spots/[id]" || pathname === "/wings/[id]") && !hasId) return;
    trackVisit("visit");
  }, [isReady, pathname, hasId, id, c, utm_campaign]);

  return (
    <>
      <DefaultSeo
        title={siteConfig.title}
        description={siteConfig.description}
        additionalLinkTags={[
          { rel: "icon", type: "image/png", href: "/favicon.png" },
        ]}
        openGraph={{
          type: "website",
          locale: "en_US",
          siteName: siteConfig.title,
          images: [
            {
              url: `${env.NEXT_PUBLIC_BASE_URL}/share-logo.webp`,
              width: 1200,
              height: 630,
              alt: `${siteConfig.title} logo`,
              type: "image/webp",
            },
          ],
        }}
        twitter={{
          handle: siteConfig.twitterHandle,
          site: siteConfig.twitterHandle,
          cardType: "summary_large_image",
        }}
      />
      <SessionProvider session={session}>
        <TooltipProvider delayDuration={0}>
          <Component {...pageProps} />
        </TooltipProvider>
      </SessionProvider>
    </>
  );
};

export default trpc.withTRPC(MyApp);
