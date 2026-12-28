"use client";

import { t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import { useEffect, useState } from "react";

import { SECOND_LINK } from "@/lib/buttons";
import { CallNumber } from "@/lib/emergency/call-number";
import { CardView } from "@/lib/emergency/card-view";
import { type Copy, deviceCopy } from "@/lib/emergency/device";
import { NewPageLink } from "@/lib/new-page-link";

/**
 * The copy of the card on this device. It asks the server for nothing, because it must work
 * without a network and without signing in. worker/route.ts, beside this file, keeps the page.
 */
export default function SosPage() {
  const [copy, setCopy] = useState<Copy | null>();
  useEffect(() => {
    const look = () => setCopy(deviceCopy());
    look();
    // Changed or removed in another tab.
    window.addEventListener("storage", look);
    return () => window.removeEventListener("storage", look);
  }, []);
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 px-4 py-8">
      <Heading level={1}>{t("en", "emergency.card.title")}</Heading>
      {copy === undefined ? null : (
        <>
          <CallNumber key={copy?.card.country} country={copy?.card.country ?? null} />
          {copy ? (
            <CardView card={copy.card} />
          ) : (
            <Card>
              <Heading level={2} className="!text-xl">
                {t("en", "emergency.device.none")}
              </Heading>
              <Text className="mt-2">{t("en", "emergency.device.noneWhy")}</Text>
            </Card>
          )}
          <div>
            <NewPageLink href="/me/emergency" className={SECOND_LINK}>
              {t("en", "emergency.device.toCard")}
            </NewPageLink>
          </div>
        </>
      )}
    </main>
  );
}
