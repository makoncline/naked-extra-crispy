import { signIn, signOut, useSession } from "next-auth/react";
import { useRouter } from "next/router";
import Image from "next/image";
import Link from "next/link";
import { Map, MapPin, Star, UserRound } from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import { siteConfig } from "../siteConfig";
import drum from "../../public/drumWing.webp";

const links = [
  { href: "/spots", label: "Spots", icon: MapPin },
  { href: "/ratings", label: "Ratings", icon: Star },
  { href: "/map", label: "Map", icon: Map },
];

export const Navigation = () => {
  const { pathname } = useRouter();
  const { data: session, status } = useSession();

  return (
    <header className="masthead">
      <nav className="page-width" aria-label="Main">
        <Link href="/" prefetch={false} className="brand" aria-label={siteConfig.title}>
          <Image src={drum} alt="" width={56} unoptimized />
          <span className="ink">NXC</span>
        </Link>
        <div className="nav-links">
          {links.map(({ href, label, icon: Icon }) => (
            <Link
              href={href}
              prefetch={false}
              key={href}
              aria-current={pathname === href ? "page" : undefined}
            >
              <Icon aria-hidden="true" /> {label}
            </Link>
          ))}
        </div>
        {session ? (
          <DropdownMenu>
            <DropdownMenuTrigger className="sign-in">
              <UserRound aria-hidden="true" /> Account
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>{session.user?.email}</DropdownMenuLabel>
              {process.env.NEXT_PUBLIC_VERCEL_ENV !== "preview" && siteConfig.adminUserIds.includes(session.user?.id ?? "") && (
                <DropdownMenuItem asChild>
                  <Link href="/growth">Guide activity</Link>
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={() => void signOut()}>Sign out</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <button
            className="sign-in"
            disabled={status === "loading"}
            onClick={() => signIn("google")}
          >
            <UserRound aria-hidden="true" /> Sign in
          </button>
        )}
      </nav>
    </header>
  );
};
