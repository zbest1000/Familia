"use client";

import { t } from "@familia/copy";
import { Text } from "@familia/ui-web";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { SECOND_BUTTON } from "@/lib/buttons";
import { type Kind, KINDS, TEXTS } from "@/lib/legal-texts";

import type { Me } from "@familia/sdk";

// Which notices were closed, kept in this browser. It is a list of hashes, so what stays
// says neither who was here nor what they read. Agreeing would be the wrong thing to
// record for it, because they did not.
const CLOSED = "closed-notices";

function closed(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(CLOSED) ?? "[]");
    return Array.isArray(list) ? list.filter((mark) => typeof mark === "string") : [];
  } catch {
    return []; // Storage is blocked or changed by hand. Then the notice comes again.
  }
}

async function markOf(user: Me, kind: Kind): Promise<string> {
  // eslint-disable-next-line security/detect-object-injection -- one of two names
  const about = new TextEncoder().encode(`${user.id} ${kind} ${TEXTS[kind].version}`);
  const hash = await crypto.subtle.digest("SHA-256", about);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** The texts that this person agreed to in an older version, which still counts. */
function changedFor(user: Me): Kind[] {
  if (user.accountState !== "ready") return [];
  return KINDS.filter(
    (kind) =>
      !user.consents.some(
        (consent) =>
          consent.kind === kind &&
          !consent.withdrawnAt &&
          // eslint-disable-next-line security/detect-object-injection -- one of two names
          consent.version === TEXTS[kind].version,
      ),
  );
}

/**
 * Says that a text has changed when nobody has to agree again. If they had to, the account
 * would not be ready. It stays until it is closed, and then it does not come back.
 */
export function NewTexts({ user }: { user: Me }) {
  const [notices, setNotices] = useState<{ kind: Kind; mark: string }[]>([]);
  const place = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let left = false;
    const find = async () => {
      const all = await Promise.all(
        changedFor(user).map(async (kind) => ({ kind, mark: await markOf(user, kind) })),
      );
      if (!left) setNotices(all.filter(({ mark }) => !closed().includes(mark)));
    };
    void find();
    return () => {
      left = true;
    };
  }, [user]);

  function onClose(mark: string) {
    flushSync(() => setNotices((all) => all.filter((notice) => notice.mark !== mark)));
    // The button is gone, and the keyboard goes on from here.
    place.current?.focus();
    try {
      localStorage.setItem(CLOSED, JSON.stringify([...closed(), mark]));
    } catch {
      // Storage is blocked.
    }
  }

  const shown = notices.map(({ kind, mark }) => (
    <aside key={mark} className="border-b border-zinc-300 bg-surface2 px-4 py-3">
      <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        {/* eslint-disable-next-line security/detect-object-injection -- one of two names */}
        <Text>{t("en", "notice.changed", { title: TEXTS[kind].title })}</Text>
        <Link href={`/legal/${kind}`} target="_blank" rel="noreferrer" className="py-1 underline">
          {t("en", "notice.read")}
        </Link>
        <button type="button" onClick={() => onClose(mark)} className={SECOND_BUTTON}>
          {t("en", "notice.close")}
        </button>
      </div>
    </aside>
  ));
  return (
    <div ref={place} tabIndex={-1} className="outline-none">
      {shown}
    </div>
  );
}
