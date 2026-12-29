"use client";

import { t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import { useState } from "react";

import { api } from "@/lib/api";
import { AskFirst } from "@/lib/ask-first";
import { MAIN_BUTTON, SECOND_BUTTON } from "@/lib/buttons";
import { dateInWords } from "@/lib/details-form";
import { QrCode } from "@/lib/qr-code";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { whyFailed } from "@/lib/why-failed";

import type { GuardianInvite } from "@familia/sdk";

/** The teen's link for a parent or guardian, and its code. */
export function InviteGuardian({
  link,
  onChange,
}: {
  /** The one that works now. */
  link: GuardianInvite | null;
  onChange: (link: GuardianInvite | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLElement>();

  function say(done: string | null, problem: string | null = null) {
    setSaid(done);
    setError(problem);
    refocus();
  }

  async function onMake() {
    setBusy(true);
    try {
      onChange(await api.createGuardianLink());
      say(t("en", "teen.link.made"));
    } catch (err) {
      say(null, whyFailed(err, t("en", "teen.link.makeFailed")));
    }
    setBusy(false);
  }

  async function onCopy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      say(t("en", "teen.link.copied"));
    } catch {
      say(null, t("en", "teen.link.copyFailed"));
    }
  }

  async function onShare(url: string) {
    try {
      await navigator.share({ url });
    } catch (err) {
      // They closed it without sending.
      if (err instanceof DOMException && err.name === "AbortError") return;
      say(null, t("en", "teen.link.shareFailed"));
    }
  }

  return (
    <section ref={area} aria-labelledby="invite" className="mt-8">
      <Heading level={2} id="invite" className="!text-xl">
        {t("en", "teen.link.title")}
      </Heading>
      <Text className="mt-2">{t("en", "teen.link.intro")}</Text>
      <Said>{said}</Said>
      <Said failed>{error}</Said>
      {link ? (
        <Card className="mt-4 flex flex-col items-start gap-4">
          <QrCode text={link.url} label={t("en", "teen.link.code")} />
          <Text className="text-sm">
            {t("en", "teen.link.until", { date: dateInWords(link.expiresAt) })}
          </Text>
          <div className="flex w-full flex-col gap-1">
            <label htmlFor="guardian-link" className="text-sm font-medium">
              {t("en", "teen.link.label")}
            </label>
            <input
              id="guardian-link"
              readOnly
              value={link.url}
              onFocus={(e) => e.target.select()}
              className="min-h-11 w-full min-w-0 rounded-md border border-ink-300 bg-white px-3 py-2 text-sm"
            />
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => void onCopy(link.url)} className={SECOND_BUTTON}>
              {t("en", "teen.link.copy")}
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
          </div>
          <AskFirst
            open={t("en", "teen.link.replace")}
            title={t("en", "teen.link.replace.title")}
            yes={t("en", "teen.link.replace")}
            no={t("en", "teen.link.keep")}
            failed={t("en", "teen.link.makeFailed")}
            onYes={async () => {
              onChange(await api.createGuardianLink());
              say(t("en", "teen.link.replaced"));
            }}
          >
            <Text className="text-sm">{t("en", "teen.link.stops")}</Text>
          </AskFirst>
          <AskFirst
            open={t("en", "teen.link.end")}
            title={t("en", "teen.link.end.title")}
            yes={t("en", "teen.link.end")}
            no={t("en", "teen.link.keep")}
            failed={t("en", "teen.link.endFailed")}
            onYes={async () => {
              await api.endGuardianLink();
              onChange(null);
              say(t("en", "teen.link.ended"));
            }}
          >
            <Text className="text-sm">{t("en", "teen.link.stops")}</Text>
          </AskFirst>
        </Card>
      ) : (
        <button
          type="button"
          data-focus
          disabled={busy}
          onClick={() => void onMake()}
          className={`${MAIN_BUTTON} !mt-4`}
        >
          {t("en", "teen.link.make")}
        </button>
      )}
    </section>
  );
}
