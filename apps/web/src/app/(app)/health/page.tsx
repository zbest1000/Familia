"use client";

import { doseOf, t } from "@familia/copy";
import { isCurrent, isDenied, TEXT_LIMITS } from "@familia/domain";
import { Card, Heading, Text } from "@familia/ui-web";
import { useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import { api } from "@/lib/api";
import { Field, type FieldProblem, findProblem, goToProblem } from "@/lib/field";
import { LoadFailed } from "@/lib/load-failed";
import { RecordMarks } from "@/lib/record-marks";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { whyNotSaved } from "@/lib/why-failed";

import type { Condition, Medication } from "@familia/domain";

const SEVERITIES = ["mild", "moderate", "severe"] as const;

export default function HealthPage() {
  const [meds, setMeds] = useState<Medication[] | null>(null);
  const [conditions, setConditions] = useState<Condition[] | null>(null);
  const [failed, setFailed] = useState(false);
  /** A change that couldn't be saved. The records stay on the page. */
  const [error, setError] = useState<string | null>(null);
  /** The change that was just saved. */
  const [said, setSaid] = useState<string | null>(null);
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const { area, refocus } = useRefocus<HTMLElement>();

  // From the Add page, which kind they chose.
  const wanted = useSearchParams().get("add");
  const [showAddMed, setShowAddMed] = useState(wanted === "medication");
  const [medName, setMedName] = useState("");
  const [medDoseText, setMedDoseText] = useState("");
  const [medFrequency, setMedFrequency] = useState("");
  const [medReason, setMedReason] = useState("");

  const [showAddCondition, setShowAddCondition] = useState(wanted === "condition");
  const [condName, setCondName] = useState("");
  const [condSeverity, setCondSeverity] = useState("");

  useEffect(() => {
    void refresh();
  }, []);

  const loaded = meds !== null && conditions !== null;
  useEffect(() => {
    if (loaded && wanted) document.getElementById(`${wanted}-name`)?.focus();
  }, [loaded, wanted]);

  async function refresh() {
    setFailed(false);
    try {
      const [m, c] = await Promise.all([api.listMedications(), api.listConditions()]);
      setMeds(m);
      setConditions(c);
    } catch {
      setFailed(true);
    }
  }

  /** False if a field can't be saved as it is. Then the person is taken there. */
  function allRight(fields: Parameters<typeof findProblem>[0]): boolean {
    const found = findProblem(fields);
    setError(null);
    setSaid(null);
    setProblem(found);
    if (found) goToProblem(found);
    return !found;
  }

  /** Runs a change, and says how it went. */
  async function save(change: () => Promise<unknown>, done: string, failed: string) {
    const opener = document.activeElement;
    setError(null);
    setSaid(null);
    try {
      await change();
    } catch (err) {
      setError(whyNotSaved(err, failed));
      refocus(opener);
      return;
    }
    setSaid(done);
    refocus();
    await refresh();
  }

  /** Empty each time: what was cancelled is not an answer. */
  function showMedForm(show: boolean) {
    setMedName("");
    setMedDoseText("");
    setMedFrequency("");
    setMedReason("");
    setProblem(null);
    setShowAddMed(show);
  }

  function showConditionForm(show: boolean) {
    setCondName("");
    setCondSeverity("");
    setProblem(null);
    setShowAddCondition(show);
  }

  function onAddMed(e: FormEvent) {
    e.preventDefault();
    const fields = [
      {
        id: "medication-name",
        label: t("en", "health.name"),
        value: medName,
        limit: TEXT_LIMITS.medicationName,
        needed: t("en", "health.noName"),
      },
      {
        id: "medication-dose",
        label: t("en", "health.dose"),
        value: medDoseText,
        limit: TEXT_LIMITS.dose,
      },
      {
        id: "medication-frequency",
        label: t("en", "health.frequency"),
        value: medFrequency,
        limit: TEXT_LIMITS.frequency,
      },
      {
        id: "medication-reason",
        label: t("en", "health.reason"),
        value: medReason,
        limit: TEXT_LIMITS.medicationReason,
      },
    ];
    if (!allRight(fields)) return;
    const name = medName.trim();
    void save(
      async () => {
        await api.addMedication({
          name,
          doseText: medDoseText.trim() || undefined,
          frequencyText: medFrequency.trim() || undefined,
          reason: medReason.trim() || undefined,
          status: "active",
        } as Partial<Medication>);
        showMedForm(false);
      },
      t("en", "health.added", { name }),
      t("en", "record.addMedicationFailed"),
    );
  }

  function onAddCondition(e: FormEvent) {
    e.preventDefault();
    const field = {
      id: "condition-name",
      label: t("en", "health.name"),
      value: condName,
      limit: TEXT_LIMITS.conditionName,
      needed: t("en", "health.noName"),
    };
    if (!allRight([field])) return;
    const name = condName.trim();
    void save(
      async () => {
        await api.addCondition({
          name,
          // Undefined for "Not sure" too: neither says anything about the condition.
          severity: SEVERITIES.find((severity) => severity === condSeverity),
          status: "active",
        } as Partial<Condition>);
        showConditionForm(false);
      },
      t("en", "health.added", { name }),
      t("en", "record.addConditionFailed"),
    );
  }

  function onComplete({ id, name }: Medication) {
    if (!confirm("Mark this medication as completed?")) return;
    void save(
      () => api.updateMedication(id, { status: "completed" }),
      t("en", "health.completed", { name }),
      t("en", "record.changeMedicationFailed"),
    );
  }

  if (failed) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-8">
        <Heading level={1}>Health</Heading>
        <LoadFailed
          className="mt-6"
          message={t("en", "health.loadFailed")}
          onRetry={() => void refresh()}
        />
      </main>
    );
  }
  if (!meds || !conditions) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-8">
        <Heading level={1}>Health</Heading>
        <Text emphasis="secondary" className="mt-2">
          Loading…
        </Text>
      </main>
    );
  }

  return (
    <main ref={area} className="mx-auto max-w-3xl px-4 py-8">
      <Heading level={1}>Health</Heading>
      <Text emphasis="secondary" className="mt-2">
        Your medications and conditions.
      </Text>
      {error ? (
        <Text role="alert" emphasis="error" className="mt-4 text-sm">
          {error}
        </Text>
      ) : null}
      <Said>{said}</Said>

      {/* Medications */}
      <Card className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <Heading level={2} className="!text-xl">
            Medications ({meds.filter(isCurrent).length} active)
          </Heading>
          <button
            onClick={() => showMedForm(!showAddMed)}
            className="min-h-11 min-w-11 text-sm text-zinc-600 underline"
          >
            {showAddMed ? "Cancel" : "Add"}
          </button>
        </div>

        {showAddMed ? (
          <form onSubmit={onAddMed} className="mt-3 flex flex-col gap-3">
            <Field
              id="medication-name"
              label={t("en", "health.name")}
              placeholder="e.g. Levothyroxine"
              value={medName}
              onChange={setMedName}
              required
              problem={problem}
            />
            <Field
              id="medication-dose"
              label={t("en", "health.dose")}
              placeholder="e.g. 50 mcg"
              value={medDoseText}
              onChange={setMedDoseText}
              problem={problem}
            />
            <Field
              id="medication-frequency"
              label={t("en", "health.frequency")}
              placeholder="e.g. once daily"
              value={medFrequency}
              onChange={setMedFrequency}
              problem={problem}
            />
            <Field
              id="medication-reason"
              label={t("en", "health.reason")}
              placeholder="e.g. Hashimoto's"
              value={medReason}
              onChange={setMedReason}
              problem={problem}
            />
            <button
              type="submit"
              className="min-h-11 rounded-md bg-zinc-900 px-3 py-2 text-sm font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900"
            >
              Save
            </button>
          </form>
        ) : null}

        {meds.length === 0 ? (
          <Text emphasis="secondary" className="mt-2">
            No medications yet. Add what you take — including supplements and over-the-counter.
          </Text>
        ) : (
          <ul className="mt-3 space-y-1 text-sm">
            {meds.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-x-3">
                <span className="min-w-0 break-words">
                  {m.name}
                  {doseOf(m) ? <span className="text-zinc-500"> · {doseOf(m)}</span> : null}
                  {m.frequencyText ? (
                    <span className="text-zinc-500"> · {m.frequencyText}</span>
                  ) : null}
                  <RecordMarks record={m} />
                  {m.status !== "active" && m.status !== "unknown" ? (
                    <span className="ml-2 text-xs text-zinc-500">
                      [{t("en", `record.status.${m.status}`)}]
                    </span>
                  ) : null}
                </span>
                {m.status === "active" ? (
                  <button
                    onClick={() => onComplete(m)}
                    className="min-h-11 min-w-11 text-sm text-zinc-600 underline"
                  >
                    Mark as completed
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Conditions */}
      <Card className="mt-4">
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <Heading level={2} className="!text-xl">
            Conditions ({conditions.filter(isCurrent).length} active)
          </Heading>
          <button
            onClick={() => showConditionForm(!showAddCondition)}
            className="min-h-11 min-w-11 text-sm text-zinc-600 underline"
          >
            {showAddCondition ? "Cancel" : "Add"}
          </button>
        </div>

        {showAddCondition ? (
          <form onSubmit={onAddCondition} className="mt-3 flex flex-col gap-3">
            <Field
              id="condition-name"
              label={t("en", "health.name")}
              placeholder="e.g. Hashimoto's thyroiditis"
              value={condName}
              onChange={setCondName}
              required
              problem={problem}
            />
            <label htmlFor="condition-severity" className="text-sm font-medium">
              {t("en", "health.severity")}
            </label>
            <select
              id="condition-severity"
              value={condSeverity}
              onChange={(e) => setCondSeverity(e.target.value)}
              className="min-h-11 rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            >
              <option value="">{t("en", "health.severity.choose")}</option>
              {SEVERITIES.map((severity) => (
                <option key={severity} value={severity}>
                  {t("en", `health.severity.${severity}`)}
                </option>
              ))}
              <option value="notSure">{t("en", "health.severity.notSure")}</option>
            </select>
            <button
              type="submit"
              className="min-h-11 rounded-md bg-zinc-900 px-3 py-2 text-sm font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900"
            >
              Save
            </button>
          </form>
        ) : null}

        {conditions.length === 0 ? (
          <Text emphasis="secondary" className="mt-2">
            {t("en", "health.noConditions")}
          </Text>
        ) : (
          <ul className="mt-3 space-y-1 text-sm">
            {conditions.map((c) => (
              <li key={c.id} className="break-words">
                {c.name}
                {c.severity && c.severity !== "unknown" ? (
                  <span className="text-zinc-500">
                    {" · "}
                    {t("en", `record.severity.${c.severity}`)}
                  </span>
                ) : null}
                {isDenied(c) ? null : <RecordMarks record={c} />}
                {isDenied(c) ? (
                  <span className="ml-2 text-xs text-zinc-500">
                    [
                    {t(
                      "en",
                      c.verificationStatus === "refuted"
                        ? "record.refuted"
                        : "record.enteredInError",
                    )}
                    ]
                  </span>
                ) : c.status !== "active" && c.status !== "unknown" ? (
                  <span className="ml-2 text-xs text-zinc-500">
                    [{t("en", `record.status.${c.status}`)}]
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </main>
  );
}
