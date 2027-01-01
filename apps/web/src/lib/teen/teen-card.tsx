"use client";

import { type CopyKey, t } from "@familia/copy";
import { isNotFound, type MyTeen } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useState } from "react";

import { api } from "@/lib/api";
import { AskFirst } from "@/lib/ask-first";
import { SECOND_BUTTON } from "@/lib/buttons";
import { dateInWords } from "@/lib/details-form";
import { CardView } from "@/lib/emergency/card-view";
import { fullName } from "@/lib/names";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { useSession } from "@/lib/session";
import { inOneList, kindInWords } from "@/lib/sharing/words";
import { whyFailed } from "@/lib/why-failed";

import type { EmergencyView } from "@familia/domain";

/** A teen whose account I confirmed: all that I can see of them, and how to end it. */
export function TeenCard({ teen, onEnded }: { teen: MyTeen; onEnded: () => void }) {
  const { familyEnabled } = useSession();
  const name = fullName(teen);
  return (
    <Card className="flex flex-col items-start gap-3 [&>*]:max-w-full">
      <Heading level={3} className="!text-lg [overflow-wrap:anywhere]">
        {t("en", "teen.mine.teen", { name, age: teen.age })}
      </Heading>
      <Text>
        {t("en", "teen.mine.teen.since", {
          date: dateInWords(teen.confirmedAt),
          relationship: t("en", `teen.relationship.${teen.relationship}` as CopyKey),
        })}
      </Text>
      <Text>{t("en", "teen.mine.teen.sees")}</Text>
      {familyEnabled ? <SharedBy teen={teen} name={name} /> : null}
      <EmergencyOf id={teen.id} name={name} />
      <AskFirst
        open={t("en", "teen.mine.end")}
        label={t("en", "teen.mine.end.of", { name })}
        title={t("en", "teen.mine.end.title", { name })}
        yes={t("en", "teen.mine.end")}
        no={t("en", "teen.mine.end.keep")}
        failed={t("en", "teen.mine.end.failed")}
        onYes={async () => {
          try {
            await api.stopBeingGuardian(teen.id);
          } catch (err) {
            // It had ended already, as in another tab.
            if (!isNotFound(err)) throw err;
          }
          onEnded();
        }}
      >
        <Text className="text-sm">{t("en", "teen.mine.end.does")}</Text>
        <Text className="text-sm">{t("en", "teen.mine.end.again")}</Text>
      </AskFirst>
    </Card>
  );
}

/** Only which kinds. The records are on the page for what others share, as for any relative. */
function SharedBy({ teen: { shares }, name }: { teen: MyTeen; name: string }) {
  if (shares.length === 0) return <Text>{t("en", "shared.from.nothing", { name })}</Text>;
  return (
    <>
      <Text>{t("en", "teen.mine.teen.shares", { kinds: inOneList(shares.map(kindInWords)) })}</Text>
      <Link href="/family/shared" className="inline-flex min-h-11 items-center underline">
        {t("en", "shared.from", { name })}
      </Link>
    </>
  );
}

/** Only when they ask for it, because the teen's log says that it was opened. */
function EmergencyOf({ id, name }: { id: string; name: string }) {
  const [card, setCard] = useState<EmergencyView | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  async function onOpen() {
    setBusy(true);
    setSaid(null);
    setError(null);
    try {
      const opened = await api.teenEmergencyCard(id);
      setCard(opened.card);
      if (!opened.card) setSaid(t("en", "teen.mine.card.none"));
    } catch (err) {
      setError(whyFailed(err, t("en", "teen.mine.card.failed")));
    }
    setBusy(false);
    refocus();
  }

  return (
    <div ref={area} className="flex w-full flex-col items-start gap-3 [&>*]:max-w-full">
      {card ? (
        <>
          <div data-focus tabIndex={-1} className="w-full outline-none">
            <CardView card={card} />
          </div>
          <button
            type="button"
            onClick={() => {
              setCard(null);
              refocus();
            }}
            className={SECOND_BUTTON}
          >
            {t("en", "teen.mine.card.close")}
          </button>
        </>
      ) : (
        <>
          <Said className="">{said}</Said>
          <Said failed className="">
            {error}
          </Said>
          <button
            type="button"
            data-focus
            disabled={busy}
            aria-label={t("en", "teen.mine.card.of", { name })}
            onClick={() => void onOpen()}
            className={SECOND_BUTTON}
          >
            {t("en", "teen.mine.card")}
          </button>
        </>
      )}
      <Text emphasis="secondary" className="text-sm">
        {t("en", "teen.mine.card.logged")}
      </Text>
    </div>
  );
}
