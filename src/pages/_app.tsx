import { useEffect } from "react";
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
  useEffect(() => {
    if (window.location.pathname !== "/growth") trackVisit("visit");
  }, [Component]);

  return (
    <>
      <DefaultSeo
        title={siteConfig.title}
        description={siteConfig.description}
        canonical={env.NEXT_PUBLIC_BASE_URL}
        openGraph={{
          type: "website",
          locale: "en_US",
          url: env.NEXT_PUBLIC_BASE_URL,
          siteName: siteConfig.title,
          title: siteConfig.title,
          description: siteConfig.description,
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
