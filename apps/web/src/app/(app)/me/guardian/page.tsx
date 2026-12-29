"use client";

import { type CopyKey, t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import { dateInWords } from "@/lib/details-form";
import { LoadFailed } from "@/lib/load-failed";
import { fullName } from "@/lib/names";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { GuardianNotices } from "@/lib/teen/news";
import { TeenCard } from "@/lib/teen/teen-card";

import type { Guardians, MyGuardian } from "@familia/sdk";

/** Both sides: who confirmed my account, and whose account I confirmed. */
export default function MyGuardianPage() {
  const [data, setData] = useState<Guardians | null>(null);
  const [failed, setFailed] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setData(await api.guardians());
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => void load(), [load]);

  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <Heading level={1}>{t("en", "teen.mine.title")}</Heading>
      <div ref={area}>
        <Said className="mt-4 [overflow-wrap:anywhere]">{said}</Said>
      </div>
      {failed ? (
        <LoadFailed
          className="mt-6"
          message={t("en", "teen.mine.loadFailed")}
          onRetry={() => void load()}
        />
      ) : null}
      {!data && !failed ? (
        <Text emphasis="secondary" className="mt-4">
          {t("en", "state.loading")}
        </Text>
      ) : null}
      {data ? (
        <>
          <GuardianNotices
            notices={data.notices}
            onSeen={() => setData({ ...data, notices: [] })}
          />
          {data.guardian ? <Guardian guardian={data.guardian} /> : null}
          {data.teens.length > 0 ? (
            <section aria-labelledby="teens" className="mt-6">
              <Heading level={2} id="teens" className="!text-xl">
                {t("en", "teen.mine.teens")}
              </Heading>
              <ul className="mt-3 space-y-4">
                {data.teens.map((teen) => (
                  <li key={teen.id}>
                    <TeenCard
                      teen={teen}
                      onEnded={() => {
                        const teens = data.teens.filter(({ id }) => id !== teen.id);
                        setData({ ...data, teens });
                        setSaid(t("en", "teen.mine.end.done", { name: fullName(teen) }));
                        refocus();
                      }}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {!data.guardian && data.teens.length === 0 ? (
            <Card className="mt-6 space-y-2">
              <Text>{t("en", "teen.mine.none")}</Text>
              <Text emphasis="secondary">{t("en", "teen.mine.none.how")}</Text>
            </Card>
          ) : null}
          <Text emphasis="secondary" className="mt-6 text-sm">
            {t("en", "teen.notReviewed")}
          </Text>
        </>
      ) : null}
      <Link href="/me" className="mt-6 inline-flex min-h-11 items-center underline">
        {t("en", "nav.me")}
      </Link>
    </main>
  );
}

function Guardian({ guardian }: { guardian: MyGuardian }) {
  const { relationship, confirmedAt, cardOpenedAt } = guardian;
  return (
    <section aria-labelledby="guardian" className="mt-6">
      <Heading level={2} id="guardian" className="!text-xl">
        {t("en", "teen.mine.guardian")}
      </Heading>
      <Card className="mt-3 space-y-3">
        <Heading level={3} className="!text-lg [overflow-wrap:anywhere]">
          {fullName(guardian)}
        </Heading>
        <Text>
          {t("en", "teen.mine.guardian.since", {
            relationship: t("en", `teen.relationship.${relationship}` as CopyKey),
            date: dateInWords(confirmedAt),
          })}
        </Text>
        <Text>{t("en", "teen.mine.guardian.sees")}</Text>
        <Text>
          {cardOpenedAt
            ? t("en", "teen.mine.guardian.cardOpened", { date: dateInWords(cardOpenedAt) })
            : t("en", "teen.mine.guardian.cardNever")}
        </Text>
        <Text>{t("en", "teen.mine.guardian.ends")}</Text>
        <Text emphasis="secondary">{t("en", "teen.mine.guardian.until")}</Text>
      </Card>
    </section>
  );
}
