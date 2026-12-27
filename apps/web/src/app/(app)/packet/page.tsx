"use client";

import { t } from "@familia/copy";
import { TEXT_LIMITS } from "@familia/domain";
import { packetProblem } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { type FormEvent, useRef, useState } from "react";

import { api } from "@/lib/api";
import { MAIN_BUTTON } from "@/lib/buttons";
import { download } from "@/lib/download";
import { useDraft } from "@/lib/drafts";
import { Field, type FieldProblem, findProblem, goToProblem } from "@/lib/field";
import { useFreshAuth } from "@/lib/fresh-auth";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { useSaving } from "@/lib/saving";
import { useSession } from "@/lib/session";
import { whyNotSaved } from "@/lib/why-failed";

const EMPTY = { reason: "", includeMedications: true, includeConditions: true };

export default function PacketPage() {
  const [draft, setDraft, forget] = useDraft("packet", EMPTY);
  const { reason, includeMedications, includeConditions } = draft;
  const set = (some: Partial<typeof EMPTY>) => {
    setDraft({ ...draft, ...some });
    setMade(false);
  };
  const [made, setMade] = useState(false);
  const { busy, begin, end, isHere, tell } = useSaving("packet");
  const [error, setError] = useState<string | null>(null);
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const { shown } = useSession();
  const { withFreshAuth, freshAuthDialog } = useFreshAuth();
  const button = useRef<HTMLButtonElement>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  async function onGenerate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMade(false);
    const found = findProblem([
      {
        id: "reason",
        label: t("en", "packet.reason"),
        value: reason,
        limit: TEXT_LIMITS.packetReason,
      },
    ]);
    setProblem(found);
    if (found) return goToProblem(found);
    if (!begin()) return;
    const page = { href: "/packet", name: t("en", "left.packet.page") } as const;
    let isMade = false;
    try {
      const packet = await withFreshAuth(() =>
        api.generateDoctorPacket({
          reason: reason.trim() || undefined,
          includeMedications,
          includeConditions,
        }),
      );
      if (!packet) {
        if (!isHere()) tell({ failed: true, text: t("en", "left.packet.notYet"), page });
        return;
      }
      // Someone else may be signed in now. Then this page closes, or is closed already.
      await shown();
      const date = new Date().toISOString().slice(0, 10);
      const file = { blob: packet.result, name: t("en", "packet.fileName", { date }) };
      isMade = true;
      forget();
      if (!isHere()) return tell({ text: t("en", "left.packet.ready"), file });
      download(file.blob, file.name);
      setMade(true);
    } catch (err) {
      if (!isHere()) {
        // Not packetProblem(), which can name what is in their records.
        const text = whyNotSaved(err, t("en", "left.packet.failed"));
        return tell({ failed: true, text, page });
      }
      setError((await packetProblem(err)) ?? whyNotSaved(err, t("en", "packet.failed")));
    } finally {
      end(isMade);
      refocus(isMade ? null : button.current);
    }
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <Heading level={1}>Doctor packet</Heading>
      <Text emphasis="secondary" className="mt-2">
        {t("en", "packet.intro")}
      </Text>

      <Card className="mt-6">
        <form onSubmit={(e) => void onGenerate(e)} className="flex flex-col gap-3">
          {/* Not while it works: the PDF has what is on the page. */}
          <fieldset disabled={busy} className="flex min-w-0 flex-col gap-3">
            <Field
              id="reason"
              label={t("en", "packet.reason")}
              value={reason}
              onChange={(v) => set({ reason: v })}
              placeholder="e.g. Cardiology — follow-up"
              problem={problem}
            />

            <Text className="mt-3 text-sm">{t("en", "packet.sections")}</Text>
            <label className="flex min-h-11 items-center gap-3 text-sm">
              <input
                type="checkbox"
                className="h-5 w-5 shrink-0"
                checked={includeMedications}
                onChange={(e) => set({ includeMedications: e.target.checked })}
              />
              {t("en", "packet.medications")}
            </label>
            <label className="flex min-h-11 items-center gap-3 text-sm">
              <input
                type="checkbox"
                className="h-5 w-5 shrink-0"
                checked={includeConditions}
                onChange={(e) => set({ includeConditions: e.target.checked })}
              />
              {t("en", "packet.conditions")}
            </label>
          </fieldset>

          {error ? (
            <Text role="alert" emphasis="error" className="break-words text-sm">
              {error}
            </Text>
          ) : null}

          <button ref={button} type="submit" disabled={busy} className={MAIN_BUTTON}>
            {busy ? "Generating…" : "Generate PDF"}
          </button>
          <div ref={area}>
            <Said className="">{made ? t("en", "packet.made") : null}</Said>
          </div>
        </form>

        <Text emphasis="tertiary" className="mt-4 text-xs">
          {t("en", "packet.logged")}
        </Text>
      </Card>
      {freshAuthDialog}
    </main>
  );
}
