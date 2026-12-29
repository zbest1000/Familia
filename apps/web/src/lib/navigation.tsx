"use client";

import { t } from "@familia/copy";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

import { FamilyNewsProvider, useFamilyNews } from "@/lib/family-news";
import { NewTexts } from "@/lib/new-texts";
import { Icon } from "@/lib/record-looks";
import { NewsOfForms } from "@/lib/saving";
import { SensitiveNotice } from "@/lib/sensitive-notice";
import { useSession } from "@/lib/session";

import type { CopyKey } from "@familia/copy";
import type { Route } from "next";

type Place = {
  href: Route;
  name: CopyKey;
  /** The addresses inside it, with all that begin with them. */
  has: string[];
  /** The lines of its icon, on a square of 24. */
  icon: string;
  onlyWithFamily?: boolean;
};

const PLACES: Place[] = [
  {
    href: "/home",
    name: "nav.home",
    has: ["/home"],
    icon: "M4 11l8-7 8 7v9h-5v-6H9v6H4z",
  },
  {
    href: "/records",
    name: "nav.records",
    has: ["/records", "/packet"],
    icon: "M6 3h9l3 3v15H6zM9 10h6M9 14h6M9 18h3",
  },
  {
    href: "/add",
    name: "nav.add",
    has: ["/add", "/checkin"],
    icon: "M12 5v14M5 12h14",
  },
  {
    href: "/family",
    name: "nav.family",
    has: ["/family", "/inbox"],
    icon: "M9 11a3 3 0 100-6 3 3 0 000 6zM3 20v-2a4 4 0 014-4h4a4 4 0 014 4v2M16 5a3 3 0 010 6M18 14a4 4 0 013 4v2",
    onlyWithFamily: true,
  },
  {
    href: "/me",
    name: "nav.me",
    has: ["/me", "/audit", "/cycle"],
    icon: "M12 11a4 4 0 100-8 4 4 0 000 8zM5 21v-2a5 5 0 015-5h4a5 5 0 015 5v2",
  },
];

/** The questions after signing up. They have their own way on, so the places aren't there. */
const isSetUp = (pathname: string) => pathname.startsWith("/setup/");

/**
 * Around every page behind sign-in: the five places, at the bottom of a phone and at the
 * side of a wide screen. The bar takes its own room at the end of the page and only sticks
 * to the edge until then, so it covers nothing, however high large text makes it. On a low
 * screen it stays at the end.
 */
export function AppFrame({ children }: { children: ReactNode }) {
  const { user, familyEnabled } = useSession();
  const pathname = usePathname();

  // Only a few pages are open to them (lib/session.tsx), so the places lead nowhere.
  if (user.accountState !== "ready") {
    return (
      <>
        <p className="mx-auto max-w-3xl px-4 pt-4">
          <Link href="/home" className="inline-flex min-h-11 items-center text-sm underline">
            {t("en", "action.back")}
          </Link>
        </p>
        {children}
      </>
    );
  }

  if (isSetUp(pathname)) {
    return (
      <>
        <NewsOfForms />
        {children}
      </>
    );
  }

  const page = (
    <div className="relative flex min-h-dvh flex-col md:flex-row">
      <SkipLink />
      <nav
        aria-label={t("en", "nav.main")}
        className="pointer-events-none sticky bottom-0 z-10 order-last p-3 md:pointer-events-auto md:order-first md:bg-ink-50 md:p-0 md:top-0 md:h-dvh md:w-56 md:max-w-[35%] md:shrink-0 md:overflow-y-auto [@media(max-height:26rem)_and_(max-width:767px)]:static"
      >
        <div className="pointer-events-auto flex flex-wrap rounded-[28px] border border-ink-200 bg-white px-2 shadow-[0_8px_30px_rgb(15_42_51/0.14)] md:flex-col md:gap-1 md:rounded-none md:border-0 md:bg-transparent md:p-3 md:shadow-none">
          {PLACES.filter((place) => familyEnabled || !place.onlyWithFamily).map((place) => (
            <PlaceLink key={place.href} place={place} pathname={pathname} />
          ))}
        </div>
      </nav>
      <div className="min-w-0 flex-1">
        <NewTexts user={user} />
        <SensitiveNotice />
        <NewsOfForms />
        {children}
      </div>
    </div>
  );
  return familyEnabled ? <FamilyNewsProvider>{page}</FamilyNewsProvider> : page;
}

/** Out of sight until the keyboard reaches it, which is before anything else. */
function SkipLink() {
  return (
    <a
      href="#content"
      onClick={(e) => {
        // Not to the address, which would add a step to the Back button.
        e.preventDefault();
        findHeading()?.focus();
      }}
      className="absolute -top-[200vh] left-2 z-20 inline-flex min-h-11 items-center rounded-md border border-ink-300 bg-white px-4 py-2 text-sm underline focus:top-2"
    >
      {t("en", "nav.skip")}
    </a>
  );
}

function PlaceLink({ place, pathname }: { place: Place; pathname: string }) {
  const { href, name, has, icon, onlyWithFamily } = place;
  const { unseen } = useFamilyNews();
  const isHere = has.some((path) => pathname === path || pathname.startsWith(`${path}/`));
  return (
    <Link
      href={href}
      // "page" only for the page that the link leads to, and "true" for one inside it.
      aria-current={pathname === href ? "page" : isHere ? "true" : undefined}
      className={`flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 px-1 py-[6px] text-xs md:min-h-11 md:flex-none md:flex-row md:justify-start md:gap-3 md:rounded-md md:px-2 md:py-2 md:text-base ${
        isHere ? "font-semibold text-ink-900" : "text-ink-700 hover:text-ink-900"
      }`}
    >
      <span
        className={`flex h-[32px] w-[48px] shrink-0 items-center justify-center rounded-full ${
          // To add something is what people come for, so it always stands out.
          href === "/add" ? "bg-ink-900 text-white" : isHere ? "bg-ink-200" : ""
        }`}
      >
        <Icon lines={icon} />
      </span>
      <span className="flex flex-col items-center md:items-start">
        {t("en", name)}
        {onlyWithFamily && unseen > 0 ? (
          <span className="font-normal text-ink-600">{t("en", "nav.new", { count: unseen })}</span>
        ) : null}
      </span>
    </Link>
  );
}

/** The title of the page, ready to get the focus. */
function findHeading(): HTMLElement | null {
  const heading = document.querySelector<HTMLElement>("main h1");
  if (heading) heading.tabIndex = -1;
  return heading;
}

/**
 * A link of this site changes the page without loading a new one, and the focus would stay
 * on a link that is gone. The heading gets it, so that the keyboard and a screen reader go
 * on from there.
 */
export function FocusNewPage() {
  const pathname = usePathname();
  const before = useRef(pathname);
  useEffect(() => {
    if (before.current === pathname) return;
    before.current = pathname;
    // Next.js has scrolled already: to the top, or to where Back leads.
    findHeading()?.focus({ preventScroll: true });
  }, [pathname]);
  return null;
}
