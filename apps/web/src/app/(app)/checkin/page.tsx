"use client";

import { t } from "@familia/copy";
import { TEXT_LIMITS } from "@familia/domain";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useState, type FormEvent } from "react";

import { api } from "@/lib/api";
import { MAIN_BUTTON, MAIN_LINK } from "@/lib/buttons";
import { type Answers, EMPTY, isNothing, LIST } from "@/lib/check-ins/answers";
import { CheckInFields } from "@/lib/check-ins/fields";
import { useDraft } from "@/lib/drafts";
import { type FieldProblem, findProblem, goToProblem } from "@/lib/field";
import { useRefocus } from "@/lib/refocus";
import { useSaving } from "@/lib/saving";
import { whyNotSurelySaved } from "@/lib/why-failed";

import type { CopyKey } from "@familia/copy";

export default function CheckInPage() {
  const [draft, setDraft, forget] = useDraft("check-in", EMPTY);
  const { physical, mental, energy, pain, symptoms, freeText } = draft;
  const { busy, begin, end, draftId, tried: tries, endDraft, isHere, tell } = useSaving("check-in");
  const set = (some: Partial<Answers>) => {
    const next = { ...draft, ...some };
    setDraft(next);
    if (isNothing(next)) endDraft();
  };
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const { area, refocus } = useRefocus<HTMLElement>();
  /** They tried to save it with nothing in it. */
  const [tried, setTried] = useState(false);

  const nothing = isNothing(draft);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setTried(nothing);
    setError(null);
    const found = findProblem([
      {
        id: "note",
        label: t("en", "checkin.note"),
        value: freeText,
        limit: TEXT_LIMITS.checkInNote,
      },
    ]);
    setProblem(found);
    if (found) goToProblem(found);
    if (nothing || found) return;
    const opener = document.activeElement;
    if (!begin()) return;
    let saved = false;
    const wasOnline = navigator.onLine;
    const answers = {
      physical,
      mental,
      energy,
      pain,
      // In one order, so that the same ones are the same answers.
      symptoms: [...symptoms].sort(),
      freeText: freeText.trim() || undefined,
    };
    const id = draftId(answers);
    try {
      await api.submitCheckIn({ ...answers, draftId: id, draftTry: tries().length });
      saved = true;
      forget();
      if (isHere()) setDone(true);
      else tell({ text: t("en", "checkin.saved") });
    } catch (err) {
      const why = (failed: CopyKey, unsure: CopyKey) =>
        whyNotSurelySaved(err, { wasOnline, failed: t("en", failed), unsure: t("en", unsure) });
      if (isHere()) setError(why("checkin.failed", "checkin.unsure"));
      else {
        tell({
          failed: true,
          text: why("left.checkIn.failed", "left.checkIn.unsure"),
          page: { href: "/checkin", name: t("en", "left.checkIn.page") },
        });
      }
    } finally {
      end(saved);
      refocus(opener);
    }
  }

  if (done) {
    return (
      <main ref={area} className="mx-auto max-w-md px-4 py-12">
        <Heading level={1} data-focus tabIndex={-1} className="outline-none">
          {t("en", "checkin.savedTitle")}
        </Heading>
        <Card role="status" className="mt-6">
          <Text emphasis="secondary">{t("en", "checkin.saved")}</Text>
          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
            <Link href="/home" className={MAIN_LINK}>
              {t("en", "journal.goHome")}
            </Link>
            <Link href={LIST} className="inline-flex min-h-11 items-center underline">
              {t("en", "journal.seePast")}
            </Link>
          </div>
        </Card>
      </main>
    );
  }

  return (
    <main ref={area} className="mx-auto max-w-2xl px-4 py-8">
      <Heading level={1}>{t("en", "checkin.title")}</Heading>
      <Text emphasis="secondary" className="mt-2">
        {t("en", "checkin.intro")}
      </Text>

      <Card className="mt-6">
        <form onSubmit={(e) => void onSubmit(e)} className="flex flex-col gap-4">
          {/* Not while it saves: what is saved is always what is on the page. */}
          <fieldset disabled={busy} className="flex min-w-0 flex-col gap-6">
            <CheckInFields answers={draft} onChange={set} problem={problem} />
          </fieldset>

          {tried && nothing ? (
            <Text role="alert" emphasis="error" className="text-sm">
              {t("en", "checkin.nothing")}
            </Text>
          ) : null}
          {error ? (
            <Text role="alert" emphasis="error" className="text-sm">
              {error}
            </Text>
          ) : null}

          <button type="submit" disabled={busy} className={MAIN_BUTTON}>
            {t("en", busy ? "form.saving" : "journal.save")}
          </button>
        </form>
      </Card>
      <Link href={LIST} className="mt-4 inline-flex min-h-11 items-center underline">
        {t("en", "journal.seePast")}
      </Link>
    </main>
  );
}
