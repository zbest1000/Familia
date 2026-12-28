// The look of health records: each kind has its own icon in its own soft color. The same on
// every page, so that people find their way by it.

import { type CopyKey, t } from "@familia/copy";
import { Card } from "@familia/ui-web";
import Link from "next/link";

import type { RecordKind } from "@/lib/records/kinds";
import type { Route } from "next";
import type { ReactNode } from "react";

export type Kind =
  | RecordKind
  | "measurements"
  | "checkIns"
  | "documents"
  | "careTeam"
  | "insurance";

/**
 * Whole class names, because Tailwind looks for them in the text of this file. The icons are
 * from Lucide: see lucide-license.txt.
 */
const LOOKS: Record<Kind, { color: string; icon: string }> = {
  conditions: {
    color: "bg-kind-conditions-soft text-kind-conditions-deep",
    icon: "M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5M3.22 13H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27",
  },
  medications: {
    color: "bg-kind-medications-soft text-kind-medications-deep",
    icon: "M10.5 20.5l10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7M8.5 8.5l7 7",
  },
  allergies: {
    color: "bg-kind-allergies-soft text-kind-allergies-deep",
    icon: "M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0M12 16.5A4.5 4.5 0 1 1 7.5 12 4.5 4.5 0 1 1 12 7.5a4.5 4.5 0 1 1 4.5 4.5 4.5 4.5 0 1 1-4.5 4.5",
  },
  vaccines: {
    color: "bg-kind-vaccines-soft text-kind-vaccines-deep",
    icon: "M18 2l4 4M17 7l3-3M19 9 8.7 19.3c-1 1-2.5 1-3.4 0l-.6-.6c-1-1-1-2.5 0-3.4L15 5M9 11l4 4M5 19l-3 3M14 4l6 6",
  },
  visits: {
    color: "bg-kind-visits-soft text-kind-visits-deep",
    icon: "M11 2v2M5 2v2M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1M8 15a6 6 0 0 0 12 0v-3M18 10a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
  },
  results: {
    color: "bg-kind-results-soft text-kind-results-deep",
    icon: "M14.5 2v17.5c0 1.4-1.1 2.5-2.5 2.5s-2.5-1.1-2.5-2.5V2M8.5 2h7M14.5 16h-5",
  },
  documents: {
    color: "bg-kind-documents-soft text-kind-documents-deep",
    icon: "M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2zM14 2v5a1 1 0 0 0 1 1h5M10 9H8M16 13H8M16 17H8",
  },
  measurements: {
    color: "bg-ink-100 text-ink-900",
    icon: "M3 3v16a2 2 0 0 0 2 2h16M7 15l4-4 3 3 6-7",
  },
  checkIns: {
    color: "bg-ink-100 text-ink-900",
    icon: "M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01",
  },
  careTeam: {
    color: "bg-ink-100 text-ink-800",
    icon: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M5 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75",
  },
  insurance: {
    color: "bg-ink-100 text-ink-900",
    icon: "M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2M16 10h2M16 14h2M6.17 15a3 3 0 0 1 5.66 0M7 11a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
  },
};

export function Icon({ lines, className = "" }: { lines: string; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`h-[24px] w-[24px] shrink-0 ${className}`}
    >
      <path d={lines} />
    </svg>
  );
}

/** Points at what a row leads to. */
export const GO_ON = "M9 6l6 6-6 6";

/** The icon of a kind, on its color. */
export function KindIcon({ kind }: { kind: Kind }) {
  // eslint-disable-next-line security/detect-object-injection -- one of our own names
  const { color, icon } = LOOKS[kind];
  return (
    <span
      aria-hidden="true"
      className={`flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl ${color}`}
    >
      <Icon lines={icon} />
    </span>
  );
}

export type KindItem = {
  kind: Kind;
  name: CopyKey;
  /** What is in it, in a few words. */
  note?: string | undefined;
  /** Not on the first page, where nobody has any yet. */
  href?: Route;
};

/** The kinds of record below each other, each a row that can be pressed all over. */
export function KindList({ items }: { items: KindItem[] }) {
  return (
    <Card className="overflow-hidden !p-0">
      <ul className="divide-y divide-ink-200">
        {items.map(({ kind, name, note, href }) => {
          const inside = (
            <>
              <KindIcon kind={kind} />
              <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-4">
                <span className="text-lg font-medium">{t("en", name)}</span>
                {note ? <span className="text-ink-600">{note}</span> : null}
              </span>
            </>
          );
          const row = "flex items-center gap-4 px-4 py-3";
          return (
            <li key={kind}>
              {href ? (
                <Link href={href} className={`${row} -outline-offset-4 hover:bg-ink-50`}>
                  {inside}
                  <Icon lines={GO_ON} className="text-ink-400" />
                </Link>
              ) : (
                <div className={row}>{inside}</div>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** The top of a page about one kind. */
export function KindHead({ kind, children }: { kind: Kind; children: ReactNode }) {
  return (
    <div>
      <KindIcon kind={kind} />
      <div className="mt-3">{children}</div>
    </div>
  );
}

export type Form = { kind: Kind; href: Route; name: CopyKey; about: CopyKey };

/** A tile for each kind that can be added. */
export function FormTiles({ items }: { items: Form[] }) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,max(9.5rem,30%)),1fr))] gap-3">
      {items.map(({ kind, href, name, about }) => (
        <li key={kind} className="flex">
          <Link
            href={href}
            className="flex min-w-0 flex-1 flex-col rounded-2xl border border-ink-200 p-4 hover:bg-ink-50"
          >
            <KindIcon kind={kind} />
            <span className="mt-4 text-lg font-medium">{t("en", name)}</span>
            <span className="text-sm text-ink-600">{t("en", about)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
