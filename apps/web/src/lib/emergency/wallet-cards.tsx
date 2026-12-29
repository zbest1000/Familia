"use client";

import { t } from "@familia/copy";
import { isCodeChanged } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { useEffect, useRef, useState } from "react";

import { api } from "@/lib/api";
import { AskFirst } from "@/lib/ask-first";
import { MAIN_LINK, SECOND_BUTTON } from "@/lib/buttons";
import { download } from "@/lib/download";
import { isAppleMobile } from "@/lib/emergency/device";
import { useFreshAuth } from "@/lib/fresh-auth";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { whyNotSaved } from "@/lib/why-failed";

type Wallet = "google" | "apple";
/** `isOn`: whether the person has a code now, which this page can't know the text of. */
type Offered = { google: boolean; apple: boolean; isOn: boolean };

/**
 * Cards for Google Wallet and Apple Wallet with the code on them, and nothing about health. It
 * shows nothing at all unless the API offers one, which needs the owner's settings.
 *
 * `url`: the code, if it was just made on this page. Without it the wallet needs a new one,
 * because we can't show a code a second time.
 *
 * `onCodeChanged`: for a page that shows `url` itself. It is called when that code turns out to
 * be replaced or switched off elsewhere. The page then has to take the code and this away, and
 * to say so. Without it, this makes the new code.
 */
export function WalletCards({
  url: made = null,
  onCodeChanged,
}: {
  url?: string | null;
  onCodeChanged?: () => void;
}) {
  const { withFreshAuth, freshAuthDialog } = useFreshAuth();
  const { area, refocus } = useRefocus<HTMLDivElement>();
  const [offered, setOffered] = useState<Offered | null>(null);
  /** Only in memory, as on the page of the code. */
  const [url, setUrl] = useState(made);
  const [withName, setWithName] = useState(false);
  const [googleLink, setGoogleLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** False once the page has another code, or none. */
  const isShown = useRef(false);

  useEffect(() => {
    let isHere = true;
    isShown.current = true;
    void (async () => {
      const wallets = await api.emergencyWallets();
      if (!wallets.google && !wallets.apple) return;
      const { link } = await api.emergencyLink();
      if (isHere) setOffered({ ...wallets, isOn: link !== null });
    })().catch(() => {
      // Without an answer it is not offered. The rest of the page works without it.
    });
    return () => {
      isHere = false;
      isShown.current = false;
    };
  }, []);

  if (!offered) return null;

  /** What went wrong, or null. */
  async function makeCard(wallet: Wallet, code: string): Promise<string | null> {
    const input = { token: code.split("#")[1] ?? "", withName };
    try {
      if (wallet === "google") {
        setGoogleLink((await api.googleWalletCard(input)).url);
        setSaid(t("en", "wallet.google.ready"));
      } else {
        const pass = await api.appleWalletCard(input);
        if (!isShown.current) return null;
        openPass(pass);
        setSaid(t("en", "wallet.apple.ready"));
      }
      return null;
    } catch (err) {
      if (await isCodeChanged(err)) {
        // Replaced or switched off elsewhere. This one opens nothing any more.
        if (onCodeChanged) {
          if (isShown.current) onCodeChanged();
          return null;
        }
        const { link } = await api.emergencyLink().catch(() => ({ link: {} }));
        setOffered((now) => now && { ...now, isOn: link !== null });
        setUrl(null);
        setGoogleLink(null);
        return t("en", "wallet.codeChanged");
      }
      return whyNotSaved(err, t("en", "wallet.failed"));
    }
  }

  /** With the code that this page has. */
  async function onAdd(wallet: Wallet, code: string) {
    const opener = document.activeElement;
    setBusy(true);
    setSaid(null);
    setError(null);
    const problem = await makeCard(wallet, code);
    setError(problem);
    setBusy(false);
    refocus(problem ? opener : null);
  }

  /** After the person agreed to a new code. */
  async function onNewCode(wallet: Wallet): Promise<void> {
    setBusy(true);
    setSaid(null);
    setError(null);
    try {
      const fresh = await withFreshAuth(() => api.turnOnEmergencyLink());
      if (!fresh) return;
      const { url: code } = fresh.result;
      setUrl(code);
      setError(await makeCard(wallet, code));
      refocus();
    } finally {
      setBusy(false);
    }
  }

  const button = (wallet: Wallet) =>
    url ? (
      <button
        key={wallet}
        type="button"
        disabled={busy}
        onClick={() => void onAdd(wallet, url)}
        className={SECOND_BUTTON}
      >
        {t("en", `wallet.add.${wallet}`)}
      </button>
    ) : (
      <AskFirst
        key={`${wallet}-new-code`}
        open={t("en", `wallet.add.${wallet}`)}
        title={t("en", offered.isOn ? "wallet.replace.sure" : "wallet.turnOn.sure")}
        yes={t("en", offered.isOn ? "wallet.replace.yes" : "wallet.turnOn.yes")}
        no={t("en", "wallet.no")}
        failed={t("en", "wallet.failed")}
        disabled={busy}
        onYes={() => onNewCode(wallet)}
        more={
          <Text className="text-sm" emphasis="secondary">
            {t("en", "wallet.replace.print")}
          </Text>
        }
      >
        <Text className="text-sm">
          {t("en", offered.isOn ? "wallet.replace.means" : "wallet.turnOn.means")}
        </Text>
      </AskFirst>
    );

  return (
    <Card className="mt-4">
      <div ref={area} className="flex flex-col items-start gap-3">
        <Heading level={2} className="!text-xl">
          {t("en", "wallet.title")}
        </Heading>
        <Text>{t("en", "wallet.about")}</Text>
        <Text className="text-sm">{t("en", "wallet.contains")}</Text>
        {offered.google ? <Text className="text-sm">{t("en", "wallet.copy.google")}</Text> : null}
        {offered.apple ? <Text className="text-sm">{t("en", "wallet.copy.apple")}</Text> : null}
        <Text className="text-sm">{t("en", "wallet.copy.means")}</Text>
        <Text className="text-sm">{t("en", "wallet.off")}</Text>
        <label className="flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            className="h-5 w-5 shrink-0"
            checked={withName}
            disabled={busy}
            onChange={(e) => {
              setWithName(e.target.checked);
              // The card behind this link was made without that choice.
              setGoogleLink(null);
              setSaid(null);
            }}
          />
          {t("en", "wallet.name")}
        </label>
        <Said className="">{said}</Said>
        <Said failed className="">
          {error}
        </Said>
        {googleLink ? (
          // Our one link to another site, apart from addresses that people type in themselves. It
          // has the signed card, and Google gets it only if the person follows it.
          // In a new tab, so that this page still has the code for the other wallet.
          // eslint-disable-next-line no-restricted-syntax -- not a page of ours
          <a href={googleLink} target="_blank" rel="noopener noreferrer" className={MAIN_LINK}>
            {t("en", "wallet.google.go")}
          </a>
        ) : offered.google ? (
          button("google")
        ) : null}
        {offered.apple ? button("apple") : null}
      </div>
      {freshAuthDialog}
    </Card>
  );
}

/**
 * On an iPhone or iPad, Safari shows a card at once if it goes to it, and only stores it if it
 * is a download. Elsewhere it is a file.
 */
function openPass(pass: Blob): void {
  if (!isAppleMobile()) return download(pass, t("en", "wallet.apple.fileName"));
  const url = URL.createObjectURL(pass);
  window.location.assign(url);
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
