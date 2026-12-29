"use client";

import { t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import { SECOND_LINK } from "@/lib/buttons";
import { LoadFailed } from "@/lib/load-failed";
import { fullName, shownName } from "@/lib/names";
import { SharedRecords } from "@/lib/sharing/shared-from";

import type { SharedBy } from "@familia/domain";

export default function SharedPage() {
  const [people, setPeople] = useState<SharedBy[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setFailed(false);
    try {
      setPeople(await api.sharedWithMe());
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => void load(), [load]);

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <Heading level={1}>{t("en", "shared.title")}</Heading>
      <Text emphasis="secondary" className="mt-2">
        {t("en", "shared.intro")}
      </Text>
      {failed ? (
        <LoadFailed
          className="mt-6"
          message={t("en", "shared.loadFailed")}
          onRetry={() => void load()}
        />
      ) : people === null ? (
        <Text emphasis="secondary" className="mt-6">
          {t("en", "state.loading")}
        </Text>
      ) : people.length === 0 ? (
        <Text className="mt-6">{t("en", "shared.none")}</Text>
      ) : (
        <ul className="mt-6 space-y-3">
          {people.map((person) => (
            <li key={person.userId}>
              <Card className="flex flex-col gap-2 break-words">
                <Heading level={2} className="!text-xl">
                  {t("en", "shared.from", { name: fullName(person) })}
                </Heading>
                <SharedRecords
                  userId={person.userId}
                  name={shownName(person.firstName)}
                  kinds={person.kinds}
                />
              </Card>
            </li>
          ))}
        </ul>
      )}
      <Link href="/family/sharing" className={`mt-8 ${SECOND_LINK}`}>
        {t("en", "sharing.open")}
      </Link>
    </main>
  );
}
