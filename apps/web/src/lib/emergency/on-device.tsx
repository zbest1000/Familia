"use client";

import { t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import { useEffect, useState } from "react";

import { api } from "@/lib/api";
import { MAIN_BUTTON, SECOND_BUTTON, SECOND_LINK } from "@/lib/buttons";
import {
  askToKeepStorage,
  deviceCopy,
  isAppleMobile,
  keepPage,
  putDeviceCopy,
  removeDeviceCopy,
} from "@/lib/emergency/device";
import { useFreshAuth } from "@/lib/fresh-auth";
import { NewPageLink } from "@/lib/new-page-link";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { useSession } from "@/lib/session";
import { whyNotSaved } from "@/lib/why-failed";

/** Keeps a copy of the card on this device, or removes it. */
export function OnThisDevice() {
  const { user } = useSession();
  const { withFreshAuth, freshAuthDialog } = useFreshAuth();
  const { area, refocus } = useRefocus<HTMLDivElement>();
  const [isKept, setIsKept] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setIsKept(deviceCopy()?.owner === user.id), [user.id]);

  async function onKeep() {
    const opener = document.activeElement;
    setBusy(true);
    setSaid(null);
    setError(null);
    try {
      const kept = await withFreshAuth(() => api.keepEmergencyCard());
      if (kept) {
        const isStored = putDeviceCopy({ owner: user.id, card: kept.result.card });
        if (!isStored) setError(t("en", "emergency.device.failed"));
        else {
          askToKeepStorage();
          // Only then: before that, it would not open without a network yet.
          const works = await keepPage();
          setSaid(t("en", works ? "emergency.device.kept" : "emergency.device.noOffline"));
          setIsKept(true);
        }
      }
    } catch (err) {
      setError(whyNotSaved(err, t("en", "emergency.device.failed")));
    }
    setBusy(false);
    refocus(opener);
  }

  function onRemove() {
    removeDeviceCopy();
    setIsKept(false);
    setError(null);
    setSaid(t("en", "emergency.device.removed"));
    refocus();
  }

  return (
    <Card className="mt-4">
      <div ref={area} className="flex flex-col items-start gap-3">
        <Heading level={2} data-focus tabIndex={-1} className="!text-xl outline-none">
          {t("en", "emergency.device.title")}
        </Heading>
        <Said className="">{said}</Said>
        <Said failed className="">
          {error}
        </Said>
        {isKept ? (
          <>
            {said ? null : <Text>{t("en", "emergency.device.kept")}</Text>}
            <Text emphasis="secondary" className="text-sm">
              {t(
                "en",
                isAppleMobile() ? "emergency.device.notHomeScreen" : "emergency.device.homeScreen",
              )}{" "}
              {t("en", "emergency.device.upToDate")}
            </Text>
            <Text className="text-sm">{t("en", "emergency.device.mayGo")}</Text>
            <div className="flex flex-wrap gap-3">
              <NewPageLink href="/sos" className={SECOND_LINK}>
                {t("en", "emergency.device.open")}
              </NewPageLink>
              <button type="button" disabled={busy} onClick={onRemove} className={SECOND_BUTTON}>
                {t("en", "emergency.device.remove")}
              </button>
            </div>
          </>
        ) : (
          <>
            <Text>{t("en", "emergency.device.about")}</Text>
            <Text emphasis="secondary" className="text-sm">
              {t("en", "emergency.device.warning")}
            </Text>
            <Text emphasis="secondary" className="text-sm">
              {t("en", "emergency.device.mayGo")}
            </Text>
            <button
              type="button"
              disabled={busy}
              onClick={() => void onKeep()}
              className={MAIN_BUTTON}
            >
              {t("en", "emergency.device.keep")}
            </button>
          </>
        )}
      </div>
      {freshAuthDialog}
    </Card>
  );
}
