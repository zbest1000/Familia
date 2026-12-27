"use client";

import { t } from "@familia/copy";
import { isProblem } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { useEffect, useRef, useState } from "react";

import { api } from "@/lib/api";
import { NewPageLink } from "@/lib/new-page-link";
import { tellOtherTabs } from "@/lib/other-tabs";
import { useRefocus } from "@/lib/refocus";
import { whyFailed } from "@/lib/why-failed";

/** `ended` is only ever the API's answer. Without a token, nobody has asked it. */
type State = "reading" | "ready" | "noLink" | "done" | "ended";

const TEXTS = {
  noLink: ["undo.noLink", "undo.noLinkWhy"],
  done: ["undo.done", "undo.next"],
  ended: ["undo.ended", "undo.endedCheck", "undo.endedWhy"],
} as const;

/**
 * Behind the link in the email that the second step is on, for someone who did not
 * turn it on. Works signed out. Opening it changes nothing, because mail programs
 * open links by themselves: only the button does.
 */
export default function UndoSecondStepPage() {
  const [state, setState] = useState<State>("reading");
  // From then on the step may be off, also when no answer came.
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLElement>();
  // Only here. Never store it, and never put it back in the address.
  const token = useRef("");

  useEffect(() => {
    const read = () => {
      const given = window.location.hash.slice(1);
      if (given) {
        token.current = given;
        window.history.replaceState(null, "", window.location.pathname);
      }
      setState(token.current ? "ready" : "noLink");
    };
    read();
    // Another link opened in this tab changes only the part after the #.
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  async function onUndo() {
    setBusy(true);
    setAsked(true);
    setError(null);
    try {
      await api.undoSecondStep(token.current);
      token.current = "";
      // It signed this browser out as well.
      tellOtherTabs();
      setState("done");
    } catch (err) {
      if (await isProblem(err, "link_ended")) setState("ended");
      else setError(whyFailed(err, t("en", "undo.failed")));
    } finally {
      setBusy(false);
      refocus();
    }
  }

  return (
    <main ref={area} className="mx-auto max-w-md px-4 py-16">
      <Heading level={1}>{t("en", "undo.title")}</Heading>
      {state === "ready" ? (
        <Card className="mt-6 flex flex-col items-start gap-3">
          <Text>{t("en", "undo.intro")}</Text>
          <Text>{t("en", "undo.does")}</Text>
          <Text>{t("en", "undo.emailFirst")}</Text>
          <button
            type="button"
            data-focus
            disabled={busy}
            onClick={() => void onUndo()}
            className="mt-2 rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {t("en", "undo.button")}
          </button>
          {error ? (
            <Text role="alert" emphasis="error" className="text-sm">
              {error}
            </Text>
          ) : null}
          {asked ? null : (
            <Text emphasis="secondary" className="text-sm">
              {t("en", "undo.wasYou")}
            </Text>
          )}
        </Card>
      ) : null}
      {state === "noLink" || state === "done" || state === "ended" ? (
        <Card className="mt-6 flex flex-col items-start gap-3">
          {TEXTS[state].map((key, i) =>
            i === 0 ? (
              <Text key={key} data-focus tabIndex={-1} className="outline-none">
                <strong>{t("en", key)}</strong>
              </Text>
            ) : (
              <Text key={key}>{t("en", key)}</Text>
            ),
          )}
          {state === "noLink" ? null : (
            <NewPageLink href="/signin?next=/me/sessions" className="py-1 underline">
              {t("en", "undo.signIn")}
            </NewPageLink>
          )}
        </Card>
      ) : null}
    </main>
  );
}
