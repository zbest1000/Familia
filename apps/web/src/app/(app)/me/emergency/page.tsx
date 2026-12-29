"use client";

import { t } from "@familia/copy";
import { addedSince, onlyWithCandidates } from "@familia/domain";
import { isTeen } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import { MAIN_LINK, SECOND_LINK } from "@/lib/buttons";
import { CallNumber } from "@/lib/emergency/call-number";
import { CardView } from "@/lib/emergency/card-view";
import { OnThisDevice } from "@/lib/emergency/on-device";
import { ToCheck } from "@/lib/emergency/to-check";
import { WalletCards } from "@/lib/emergency/wallet-cards";
import { LinkList } from "@/lib/link-list";
import { LoadFailed } from "@/lib/load-failed";
import { useSession } from "@/lib/session";

import type { EmergencyCard } from "@familia/sdk";

export default function EmergencyPage() {
  const { user } = useSession();
  const [data, setData] = useState<EmergencyCard | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setData(await api.emergencyCard());
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => void load(), [load]);

  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <Heading level={1}>{t("en", "emergency.title")}</Heading>
      <Text className="mt-2">{t("en", "emergency.intro")}</Text>
      {isTeen(user) ? <Text className="mt-2">{t("en", "teen.emergency.guardianSees")}</Text> : null}
      <div className="mt-6">
        <CallNumber country={user.country} />
      </div>
      {failed ? (
        <LoadFailed
          className="mt-4"
          message={t("en", "emergency.loadFailed")}
          onRetry={() => void load()}
        />
      ) : null}
      {!data && !failed ? <Text className="mt-4">{t("en", "state.loading")}</Text> : null}
      {data ? <ToCheck {...data.toCheck} /> : null}
      {data?.card ? <Saved data={data} /> : null}
      {data && !data.card ? (
        <Card className="mt-4">
          <Text>{t("en", "emergency.none")}</Text>
          <Link href="/me/emergency/edit" className={`mt-3 ${MAIN_LINK}`}>
            {t("en", "emergency.make")}
          </Link>
        </Card>
      ) : null}
      <Text emphasis="secondary" className="mt-6 text-sm">
        {t("en", "emergency.medicalId")}
      </Text>
    </main>
  );
}

function Saved({ data: { card, choice, savedAt, candidates } }: { data: EmergencyCard }) {
  if (!card || !choice || !savedAt) return null;
  const count = addedSince(choice, candidates, savedAt).length;
  // Not those that are over or deleted: the person did that themselves, and it looks right.
  const isHidden = choice.items.some(
    (item) =>
      candidates.some(({ id }) => id === item.id) &&
      !onlyWithCandidates(choice, candidates).items.includes(item),
  );
  return (
    <>
      <Text className="mb-2 mt-6 font-medium">{t("en", "emergency.asShown")}</Text>
      <CardView card={card} />
      {count > 0 || isHidden ? (
        <Card className="mt-4 flex flex-col gap-2">
          {count > 0 ? (
            <Text>
              {count === 1
                ? t("en", "emergency.new.one")
                : t("en", "emergency.new.many", { count })}
            </Text>
          ) : null}
          {isHidden ? <Text>{t("en", "emergency.hidden")}</Text> : null}
        </Card>
      ) : null}
      <Link href="/me/emergency/edit" className={`mt-4 ${SECOND_LINK}`}>
        {t("en", "emergency.change")}
      </Link>
      <LinkList
        items={[
          {
            href: "/me/emergency/code",
            name: "emergency.code.title",
            about: "emergency.code.about",
          },
        ]}
      />
      <OnThisDevice />
      <WalletCards />
    </>
  );
}
