"use client";

import { type CopyKey, t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useEffect, useState } from "react";

import { api } from "@/lib/api";
import { SECOND_BUTTON, SECOND_LINK } from "@/lib/buttons";
import { dateInWords } from "@/lib/details-form";
import { useSession } from "@/lib/session";
import { GUARDIAN_PAGE } from "@/lib/teen/pages";
import { whyFailed } from "@/lib/why-failed";

import type { Guardians } from "@familia/sdk";

type Notice = Guardians["notices"][number];

const textOf = ({ kind, name }: Notice): string =>
  name
    ? t("en", `teen.notice.${kind}`, { name })
    : t("en", `teen.notice.${kind}.noName` as CopyKey);

/** What the other person did, or a birthday, until they close it. Nothing if there is nothing. */
export function GuardianNotices({ notices, onSeen }: { notices: Notice[]; onSeen: () => void }) {
  const { familyEnabled } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (notices.length === 0) return null;

  async function onClose() {
    setBusy(true);
    setError(null);
    try {
      await api.seeGuardianNotices();
      onSeen();
    } catch (err) {
      setError(whyFailed(err, t("en", "teen.notice.seenFailed")));
    }
    setBusy(false);
  }

  return (
    <Card className="mt-6 flex flex-col items-start gap-3">
      <Heading level={2} className="!text-xl">
        {t("en", "teen.notice.title")}
      </Heading>
      <ul className="space-y-3">
        {notices.map((notice) => (
          <li key={notice.id}>
            <Text className="[overflow-wrap:anywhere]">{textOf(notice)}</Text>
            {notice.familyProposed && familyEnabled ? (
              <Text>{t("en", "teen.notice.familyProposed")}</Text>
            ) : null}
            <Text emphasis="secondary" className="text-sm">
              {dateInWords(notice.createdAt)}
            </Text>
          </li>
        ))}
      </ul>
      <button
        type="button"
        disabled={busy}
        onClick={() => void onClose()}
        className={SECOND_BUTTON}
      >
        {t("en", "teen.notice.seen")}
      </button>
      {error ? (
        <Text role="alert" emphasis="error" className="text-sm">
          {error}
        </Text>
      ) : null}
    </Card>
  );
}

/** On Home: that there is something new, and where. Nothing if not, or if it can't be loaded. */
export function GuardianNews() {
  const [hasNews, setHasNews] = useState(false);
  useEffect(() => {
    api.guardians().then(
      ({ notices }) => setHasNews(notices.length > 0),
      () => undefined,
    );
  }, []);
  if (!hasNews) return null;
  return (
    <Card>
      <Text>{t("en", "teen.notice.open")}</Text>
      <Link href={GUARDIAN_PAGE} className={`mt-3 ${SECOND_LINK}`}>
        {t("en", "teen.mine.title")}
      </Link>
    </Card>
  );
}
