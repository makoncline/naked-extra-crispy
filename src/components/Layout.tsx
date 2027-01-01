import Link from "next/link";
import { Header } from "./Header";
import { Navigation } from "./Navigation";
import { siteConfig } from "../siteConfig";

export const Layout = ({
  title,
  description,
  children,
  wide = false,
}: {
  title?: string;
  description?: string;
  children: React.ReactNode;
  wide?: boolean;
}) => (
  <>
    <a
      href="#main-content"
      className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:bg-background focus:p-2"
    >
      Skip to main content
    </a>
    <Header title={title} description={description} />
    <Navigation />
    <main id="main-content" className={wide ? "" : "page-width max-w-4xl py-10"}>
      {children}
    </main>
    <footer className="site-footer">
      <div className="page-width flex flex-wrap justify-between gap-2">
        <strong>{siteConfig.title}</strong>
        <Link className="underline" href="/cities/co/denver">Denver wing guide</Link>
        <span>{siteConfig.description}</span>
      </div>
    </footer>
  </>
);
