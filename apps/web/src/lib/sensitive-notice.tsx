"use client";

import { t } from "@familia/copy";
import { Text } from "@familia/ui-web";
import Link from "next/link";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";

import { api } from "@/lib/api";
import { Notice } from "@/lib/notice";
import { useSession } from "@/lib/session";

/**
 * Says that some records were marked as sensitive for them (the API's
 * scripts/mark-sensitive.ts), on every page until it is closed. Their account keeps that, so
 * it is closed on all their devices.
 */
export function SensitiveNotice() {
  const { user, refresh } = useSession();
  const [closed, setClosed] = useState(false);
  const place = useRef<HTMLDivElement>(null);
  const isOpen = user.accountState === "ready" && user.sensitiveNoticeAt !== null && !closed;

  async function onClose() {
    flushSync(() => setClosed(true));
    // The button is gone, and the keyboard goes on from here.
    place.current?.focus();
    try {
      await api.endSensitiveNotice();
      await refresh();
    } catch {
      // It comes back on the next page that is loaded, and can be closed again there.
    }
  }

  return (
    <div ref={place} tabIndex={-1} className="outline-none">
      {isOpen ? (
        <Notice onClose={() => void onClose()}>
          <Text>{t("en", "sensitive.notice")}</Text>
          <Link href="/records" className="inline-flex min-h-11 items-center underline">
            {t("en", "sensitive.noticeLink")}
          </Link>
        </Notice>
      ) : null}
    </div>
  );
}
