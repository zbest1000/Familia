"use client";

import { t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import { AskFirst } from "@/lib/ask-first";
import { MAIN_BUTTON, SECOND_BUTTON, SECOND_LINK } from "@/lib/buttons";
import { useDates } from "@/lib/dates";
import { download } from "@/lib/download";
import { pictureOf } from "@/lib/emergency/picture";
import { WalletCards } from "@/lib/emergency/wallet-cards";
import { useFreshAuth } from "@/lib/fresh-auth";
import { LoadFailed } from "@/lib/load-failed";
import { QrCode } from "@/lib/qr-code";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { whyNotSaved } from "@/lib/why-failed";

import type { EmergencyView } from "@familia/domain";
import type { EmergencyLink } from "@familia/sdk";

type Loaded = EmergencyLink & { card: EmergencyView | null };

export default function EmergencyCodePage() {
  const { moment } = useDates();
  const { withFreshAuth, freshAuthDialog } = useFreshAuth();
  const { area, refocus } = useRefocus<HTMLElement>();
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  /** Only here, and only until the page is left: we don't keep it ourselves. */
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const [link, { card }] = await Promise.all([api.emergencyLink(), api.shownEmergencyCard()]);
      setData({ ...link, card });
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => void load(), [load]);

  /** Turns it on or replaces it. False if the person did not confirm who they are. */
  async function make(): Promise<boolean> {
    const made = await withFreshAuth(() => api.turnOnEmergencyLink());
    if (!made) return false;
    const { url, createdAt } = made.result;
    setUrl(url);
    setData((now) => now && { ...now, link: { createdAt } });
    setSaid(t("en", "emergency.code.turnedOn"));
    setError(null);
    return true;
  }

  async function onTurnOn() {
    const opener = document.activeElement;
    setBusy(true);
    setSaid(null);
    setError(null);
    let isOn = false;
    try {
      isOn = await make();
    } catch (err) {
      setError(whyNotSaved(err, t("en", "emergency.code.failed")));
    }
    setBusy(false);
    refocus(isOn ? null : opener);
  }

  /** The code shown here opens nothing any more, so nobody should print it. */
  function onCodeChanged() {
    setUrl(null);
    setSaid(null);
    setError(t("en", "wallet.codeChanged.onItsPage"));
    refocus();
    void load();
  }

  return (
    <main ref={area} className="mx-auto max-w-2xl px-4 py-8">
      <Heading level={1} data-focus tabIndex={-1} className="outline-none">
        {t("en", "emergency.code.title")}
      </Heading>
      <Text className="mt-2">{t("en", "emergency.code.intro")}</Text>
      <Said>{said}</Said>
      <Said failed>{error}</Said>
      {failed ? (
        <LoadFailed
          className="mt-6"
          message={t("en", "emergency.loadFailed")}
          onRetry={() => void load()}
        />
      ) : null}
      {!data && !failed ? <Text className="mt-6">{t("en", "state.loading")}</Text> : null}
      {data ? (
        <Card className="mt-6 flex flex-col items-start gap-4">
          {!data.link ? (
            <>
              <Text>{t("en", data.card ? "emergency.code.off" : "emergency.code.needsCard")}</Text>
              {data.card ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onTurnOn()}
                  className={MAIN_BUTTON}
                >
                  {t("en", "emergency.code.turnOn")}
                </button>
              ) : (
                <Link href="/me/emergency/edit" className={SECOND_LINK}>
                  {t("en", "emergency.make")}
                </Link>
              )}
            </>
          ) : (
            <>
              <Text>{t("en", "emergency.code.on", { time: moment(data.link.createdAt) })}</Text>
              {url ? (
                <NewCode key={url} url={url} card={data.card} />
              ) : (
                <Text emphasis="secondary">{t("en", "emergency.code.once")}</Text>
              )}
              <AskFirst
                open={t("en", "emergency.code.replace")}
                title={t("en", "emergency.code.replace.sure")}
                yes={t("en", "emergency.code.replace")}
                no={t("en", "emergency.code.keep")}
                failed={t("en", "emergency.code.failed")}
                onYes={async () => {
                  if (await make()) refocus();
                }}
              >
                <Text className="text-sm">{t("en", "emergency.code.replace.means")}</Text>
              </AskFirst>
              <AskFirst
                open={t("en", "emergency.code.turnOff")}
                title={t("en", "emergency.code.turnOff.sure")}
                yes={t("en", "emergency.code.turnOff")}
                no={t("en", "emergency.code.keepOn")}
                failed={t("en", "emergency.code.failed")}
                onYes={async () => {
                  await api.turnOffEmergencyLink();
                  setUrl(null);
                  setData({ ...data, link: null });
                  setSaid(t("en", "emergency.code.turnedOff"));
                  setError(null);
                  refocus();
                }}
              >
                <Text className="text-sm">{t("en", "emergency.code.turnOff.means")}</Text>
              </AskFirst>
            </>
          )}
        </Card>
      ) : null}
      {url ? <WalletCards key={url} url={url} onCodeChanged={onCodeChanged} /> : null}
      {data ? (
        <section aria-labelledby="openings" className="mt-8">
          <Heading level={2} id="openings" className="!text-xl">
            {t("en", "emergency.code.openings")}
          </Heading>
          {data.openings.length === 0 ? (
            <Text className="mt-2">{t("en", "emergency.code.openings.none")}</Text>
          ) : (
            <>
              <Text emphasis="secondary" className="mt-1 text-sm">
                {t("en", "emergency.code.openings.about")}
              </Text>
              <Card className="mt-3 !p-0">
                <ul className="divide-y divide-ink-200">
                  {data.openings.map((time, i) => (
                    <li key={i} className="px-4 py-3">
                      {moment(time)}
                    </li>
                  ))}
                </ul>
              </Card>
            </>
          )}
        </section>
      ) : null}
      {freshAuthDialog}
    </main>
  );
}

/** The code itself, right after it was made, to print or to keep as a picture. */
function NewCode({ url, card }: { url: string; card: EmergencyView | null }) {
  const [withText, setWithText] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSave() {
    setError(null);
    try {
      download(await pictureOf(url, withText ? card : null), t("en", "emergency.code.fileName"));
    } catch {
      setError(t("en", "emergency.code.pictureFailed"));
    }
  }

  return (
    <>
      <QrCode text={url} label={t("en", "emergency.code.label")} />
      <div className="flex w-full flex-col gap-1">
        <label htmlFor="emergency-link" className="text-sm font-medium">
          {t("en", "emergency.code.link")}
        </label>
        <input
          id="emergency-link"
          readOnly
          value={url}
          onFocus={(e) => e.target.select()}
          className="min-h-11 w-full min-w-0 rounded-md border border-ink-400 bg-white px-3 py-2 text-sm"
        />
      </div>
      <label className="flex min-h-11 items-center gap-3">
        <input
          type="checkbox"
          className="h-5 w-5 shrink-0"
          aria-describedby="also-text"
          checked={withText}
          onChange={(e) => setWithText(e.target.checked)}
        />
        {t("en", "emergency.code.alsoText")}
      </label>
      <Text id="also-text" emphasis="secondary" className="text-sm">
        {t("en", "emergency.code.alsoText.hint")}
      </Text>
      <button type="button" onClick={() => void onSave()} className={SECOND_BUTTON}>
        {t("en", "emergency.code.picture")}
      </button>
      {error ? (
        <Text role="alert" emphasis="error" className="text-sm">
          {error}
        </Text>
      ) : null}
    </>
  );
}
