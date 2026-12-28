// The look of health records: each kind has its own color and icon, as the colored tabs on
// paper charts in a clinic. The same on every page, so that people find their way by it.

import { type CopyKey, t } from "@familia/copy";
import Link from "next/link";

import type { RecordKind } from "@/lib/records/kinds";
import type { Route } from "next";
import type { ReactNode } from "react";

export type FolderKind = RecordKind | "documents";

/**
 * Whole class names, because Tailwind looks for them in the text of this file. The icons are
 * from Lucide: see lucide-license.txt.
 */
const LOOKS: Record<FolderKind, { color: string; icon: string }> = {
  conditions: {
    color: "bg-tab-conditions",
    icon: "M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5M3.22 13H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27",
  },
  medications: {
    color: "bg-tab-medications",
    icon: "M10.5 20.5l10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7M8.5 8.5l7 7",
  },
  allergies: {
    color: "bg-tab-allergies",
    icon: "M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0M12 16.5A4.5 4.5 0 1 1 7.5 12 4.5 4.5 0 1 1 12 7.5a4.5 4.5 0 1 1 4.5 4.5 4.5 4.5 0 1 1-4.5 4.5",
  },
  vaccines: {
    color: "bg-tab-vaccines",
    icon: "M18 2l4 4M17 7l3-3M19 9 8.7 19.3c-1 1-2.5 1-3.4 0l-.6-.6c-1-1-1-2.5 0-3.4L15 5M9 11l4 4M5 19l-3 3M14 4l6 6",
  },
  visits: {
    color: "bg-tab-visits",
    icon: "M11 2v2M5 2v2M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1M8 15a6 6 0 0 0 12 0v-3M18 10a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
  },
  documents: {
    color: "bg-tab-documents",
    icon: "M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2zM14 2v5a1 1 0 0 0 1 1h5M10 9H8M16 13H8M16 17H8",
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

// eslint-disable-next-line security/detect-object-injection -- one of six names
const lookOf = (kind: FolderKind) => LOOKS[kind];

/** The part that stands out at the top, with the icon. */
function Tab({ kind, className = "" }: { kind: FolderKind; className?: string }) {
  const { color, icon } = lookOf(kind);
  return (
    <span
      aria-hidden="true"
      className={`flex h-[40px] w-[56px] justify-center rounded-t-lg pt-[6px] text-ink-900 ${color} ${className}`}
    >
      <Icon lines={icon} />
    </span>
  );
}

export type Folder = {
  kind: FolderKind;
  name: CopyKey;
  /** What is in it, in a few words. */
  note?: string | undefined;
  /** Not on the first page, where nobody has any yet. */
  href?: Route;
};

/**
 * Folders in a drawer, each behind the next, with their tabs side by side. globals.css places
 * them. Only what can be seen of a folder can be pressed, not the empty place beside its tab,
 * where the one behind it shows.
 */
export function Folders({ items, className = "" }: { items: Folder[]; className?: string }) {
  return (
    <ul className={`folders ${className}`}>
      {items.map(({ kind, name, note, href }) => {
        const inside = (
          <>
            <Tab kind={kind} className="folder-tab" />
            <span
              className={`folder-front flex flex-wrap items-baseline justify-between gap-x-4 rounded-xl px-4 text-ink-900 ${lookOf(kind).color}`}
            >
              <span className="font-title text-xl font-semibold group-hover:underline">
                {t("en", name)}
              </span>
              {note ? <span className="text-ink-900">{note}</span> : null}
            </span>
          </>
        );
        return (
          <li key={kind}>
            {href ? (
              <Link href={href} className="folder group">
                {inside}
              </Link>
            ) : (
              <div className="folder">{inside}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** The top of a page about one kind: its open folder. */
export function FolderHead({ kind, children }: { kind: FolderKind; children: ReactNode }) {
  return (
    <div>
      <Tab kind={kind} className="ml-4" />
      <div
        className={`relative -mt-[8px] rounded-xl px-4 pb-4 pt-3 text-ink-900 ${lookOf(kind).color}`}
      >
        {children}
      </div>
    </div>
  );
}

export type Form = { kind: FolderKind; href: Route; name: CopyKey; about: CopyKey };

/** One new sheet for each kind, to choose from. */
export function NewSheets({ items }: { items: Form[] }) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,max(9.5rem,30%)),1fr))] gap-3">
      {items.map(({ kind, href, name, about }) => (
        <li key={kind} className="flex">
          <Link
            href={href}
            className={`group flex min-w-0 flex-1 flex-col gap-1 rounded-xl p-4 text-ink-900 ${lookOf(kind).color}`}
          >
            <Icon lines={lookOf(kind).icon} />
            <span className="mt-2 font-title text-lg font-semibold group-hover:underline">
              {t("en", name)}
            </span>
            <span className="text-sm">{t("en", about)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
