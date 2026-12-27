"use client";

import { t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import { useRef, useState } from "react";

import { api } from "@/lib/api";
import { AskFirst } from "@/lib/ask-first";
import { MAIN_BUTTON, SECOND_BUTTON } from "@/lib/buttons";
import { dateInWords } from "@/lib/details-form";
import { QrCode } from "@/lib/qr-code";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { whyNoFamily } from "@/lib/why-no-family";

import type { FamilyLink } from "@familia/sdk";

/** The link and its code, for whoever manages the family. */
export function InviteWithLink({
  familyId,
  link,
  onChange,
  onMissing,
}: {
  familyId: string;
  /** The one that works now. */
  link: FamilyLink | null;
  onChange: (link: FamilyLink | null) => void;
  /** This person doesn't manage it any more, or `truth` says why, from the link there is now. */
  onMissing: (err: unknown, truth: (now: FamilyLink | null) => string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const { area, refocus } = useRefocus<HTMLElement>();

  function say(done: string | null, problem: string | null = null) {
    setSaid(done);
    setError(problem);
    refocus();
  }

  async function onMake() {
    setBusy(true);
    try {
      onChange(await api.createFamilyLink(familyId));
      say(t("en", "family.link.made"));
    } catch (err) {
      const failed = t("en", "family.link.makeFailed");
      await onMissing(err, () => failed).catch(async () => {
        say(null, await whyNoFamily(err, failed));
      });
    }
    setBusy(false);
  }

  async function onCopy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      say(t("en", "family.link.copied"));
    } catch {
      say(null, t("en", "family.link.copyFailed"));
    }
  }

  async function onShare(url: string) {
    try {
      await navigator.share({ url });
    } catch (err) {
      // They closed it without sending.
      if (err instanceof DOMException && err.name === "AbortError") return;
      say(null, t("en", "family.link.shareFailed"));
    }
  }

  const code = (url: string, className?: string) => (
    <QrCode text={url} label={t("en", "family.link.code")} className={className} />
  );
  return (
    <section ref={area} aria-labelledby="invite" className="mt-8">
      <Heading level={2} id="invite" className="!text-xl">
        {t("en", "family.link.title")}
      </Heading>
      <Text className="mt-2">{t("en", "family.link.intro")}</Text>
      <Said>{said}</Said>
      <Said failed>{error}</Said>
      {link ? (
        <Card className="mt-4 flex flex-col items-start gap-4">
          {code(link.url)}
          <Text className="text-sm">
            {t("en", "family.link.until", { date: dateInWords(link.expiresAt) })}
          </Text>
          <div className="flex w-full flex-col gap-1">
            <label htmlFor="family-link" className="text-sm font-medium">
              {t("en", "family.link.label")}
            </label>
            <input
              id="family-link"
              readOnly
              value={link.url}
              onFocus={(e) => e.target.select()}
              className="min-h-11 w-full min-w-0 rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm"
            />
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => void onCopy(link.url)} className={SECOND_BUTTON}>
              {t("en", "family.link.copy")}
            </button>
            {"share" in navigator ? (
              <button
                type="button"
                onClick={() => void onShare(link.url)}
                className={SECOND_BUTTON}
              >
                {t("en", "action.share")}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => dialog.current?.showModal()}
              className={SECOND_BUTTON}
            >
              {t("en", "family.link.big")}
            </button>
          </div>
          <dialog
            ref={dialog}
            aria-label={t("en", "family.link.code")}
            className="m-0 h-full max-h-none w-full max-w-none bg-white p-4"
          >
            <div className="flex min-h-full flex-col items-center justify-center gap-4">
              {code(link.url, "h-[80vmin] w-[80vmin]")}
              <button
                type="button"
                onClick={() => dialog.current?.close()}
                className={SECOND_BUTTON}
              >
                {t("en", "family.link.close")}
              </button>
            </div>
          </dialog>
          <AskFirst
            open={t("en", "family.link.replace")}
            title={t("en", "family.link.replace.title")}
            yes={t("en", "family.link.replace")}
            no={t("en", "family.link.keep")}
            failed={t("en", "family.link.makeFailed")}
            onYes={async () => {
              try {
                onChange(await api.createFamilyLink(familyId));
              } catch (err) {
                return onMissing(err, () => t("en", "family.link.makeFailed"));
              }
              say(t("en", "family.link.replaced"));
            }}
          >
            <Text className="text-sm">{t("en", "family.link.stops")}</Text>
          </AskFirst>
          <AskFirst
            open={t("en", "family.link.end")}
            title={t("en", "family.link.end.title")}
            yes={t("en", "family.link.end")}
            no={t("en", "family.link.keep")}
            failed={t("en", "family.link.endFailed")}
            onYes={async () => {
              try {
                await api.endFamilyLink(familyId);
              } catch (err) {
                return onMissing(err, (now) =>
                  t("en", now ? "family.link.endFailed" : "family.link.ended"),
                );
              }
              onChange(null);
              say(t("en", "family.link.ended"));
            }}
          >
            <Text className="text-sm">{t("en", "family.link.stops")}</Text>
          </AskFirst>
        </Card>
      ) : (
        <button
          type="button"
          data-focus
          disabled={busy}
          onClick={() => void onMake()}
          className={MAIN_BUTTON}
        >
          {t("en", "family.link.make")}
        </button>
      )}
    </section>
  );
}
