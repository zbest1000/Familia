"use client";

import { t } from "@familia/copy";
import { TEXT_LIMITS } from "@familia/domain";
import { packetProblem } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { useState, type FormEvent } from "react";

import { api } from "@/lib/api";
import { Field, type FieldProblem, findProblem, goToProblem } from "@/lib/field";
import { useFreshAuth } from "@/lib/fresh-auth";
import { useRefocus } from "@/lib/refocus";
import { useSession } from "@/lib/session";
import { whyFailed } from "@/lib/why-failed";

export default function PacketPage() {
  const [reason, setReason] = useState("");
  const [includeMedications, setIncludeMeds] = useState(true);
  const [includeConditions, setIncludeConditions] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const { shown } = useSession();
  const { withFreshAuth, freshAuthDialog } = useFreshAuth();
  const { area, refocus } = useRefocus<HTMLButtonElement>();

  async function onGenerate(e: FormEvent) {
    e.preventDefault();
    setError(null);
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
    setBusy(true);
    try {
      const made = await withFreshAuth(() =>
        api.generateDoctorPacket({
          reason: reason.trim() || undefined,
          includeMedications,
          includeConditions,
        }),
      );
      if (!made) return;
      // Someone else may be signed in now. Then this page closes, or is closed already.
      await shown();
      if (!area.current) return;
      const blob = made.result;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = t("en", "packet.fileName", { date: new Date().toISOString().slice(0, 10) });
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError((await packetProblem(err)) ?? whyFailed(err, t("en", "packet.failed")));
    } finally {
      setBusy(false);
      refocus(area.current);
    }
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <Heading level={1}>Doctor packet</Heading>
        <a href="/home" className="text-xs text-zinc-500 underline">
          Home
        </a>
      </div>
      <Text emphasis="secondary" className="mt-2">
        {t("en", "packet.intro")}
      </Text>

      <Card className="mt-6">
        <form onSubmit={(e) => void onGenerate(e)} className="flex flex-col gap-3">
          <Field
            id="reason"
            label={t("en", "packet.reason")}
            value={reason}
            onChange={setReason}
            placeholder="e.g. Cardiology — follow-up"
            problem={problem}
          />

          <Text className="mt-3 text-sm">{t("en", "packet.sections")}</Text>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={includeMedications}
              onChange={(e) => setIncludeMeds(e.target.checked)}
            />
            {t("en", "packet.medications")}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={includeConditions}
              onChange={(e) => setIncludeConditions(e.target.checked)}
            />
            {t("en", "packet.conditions")}
          </label>

          {error ? (
            <Text role="alert" emphasis="error" className="break-words text-sm">
              {error}
            </Text>
          ) : null}

          <button
            ref={area}
            type="submit"
            disabled={busy}
            className="mt-2 rounded-md bg-zinc-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
          >
            {busy ? "Generating…" : "Generate PDF"}
          </button>
        </form>

        <Text emphasis="tertiary" className="mt-4 text-xs">
          {t("en", "packet.logged")}
        </Text>
      </Card>
      {freshAuthDialog}
    </main>
  );
}
