"use client";

import { t } from "@familia/copy";
import { isCurrent, isDenied } from "@familia/domain";
import { Card, Heading, Text } from "@familia/ui-web";
import { useEffect, useState, type FormEvent } from "react";

import { api } from "@/lib/api";
import { LoadFailed } from "@/lib/load-failed";
import { RecordMarks } from "@/lib/record-marks";

import type { Condition, Medication } from "@familia/domain";

const SEVERITIES = ["mild", "moderate", "severe"] as const;

export default function HealthPage() {
  const [meds, setMeds] = useState<Medication[] | null>(null);
  const [conditions, setConditions] = useState<Condition[] | null>(null);
  const [failed, setFailed] = useState(false);
  /** A change that couldn't be saved. The records stay on the page. */
  const [error, setError] = useState<string | null>(null);

  const [showAddMed, setShowAddMed] = useState(false);
  const [medName, setMedName] = useState("");
  const [medDoseText, setMedDoseText] = useState("");
  const [medFrequency, setMedFrequency] = useState("");
  const [medReason, setMedReason] = useState("");

  const [showAddCondition, setShowAddCondition] = useState(false);
  const [condName, setCondName] = useState("");
  const [condSeverity, setCondSeverity] = useState("");

  useEffect(() => {
    void refresh();
  }, []);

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

  /** Empty each time: what was cancelled is not an answer. */
  function showMedForm(show: boolean) {
    setMedName("");
    setMedDoseText("");
    setMedFrequency("");
    setMedReason("");
    setShowAddMed(show);
  }

  function showConditionForm(show: boolean) {
    setCondName("");
    setCondSeverity("");
    setShowAddCondition(show);
  }

  async function onAddMed(e: FormEvent) {
    e.preventDefault();
    if (!medName.trim()) return;
    setError(null);
    try {
      await api.addMedication({
        name: medName.trim(),
        doseText: medDoseText.trim() || undefined,
        frequencyText: medFrequency.trim() || undefined,
        reason: medReason.trim() || undefined,
        status: "active",
      } as Partial<Medication>);
      showMedForm(false);
      await refresh();
    } catch {
      setError(t("en", "record.addMedicationFailed"));
    }
  }

  async function onAddCondition(e: FormEvent) {
    e.preventDefault();
    if (!condName.trim()) return;
    setError(null);
    try {
      await api.addCondition({
        name: condName.trim(),
        // Undefined for "Not sure" too: neither says anything about the condition.
        severity: SEVERITIES.find((severity) => severity === condSeverity),
        status: "active",
      } as Partial<Condition>);
      showConditionForm(false);
      await refresh();
    } catch {
      setError(t("en", "record.addConditionFailed"));
    }
  }

  async function onDeleteMed(id: string) {
    if (!confirm("Mark this medication as completed?")) return;
    setError(null);
    try {
      await api.deleteMedication(id);
      await refresh();
    } catch {
      setError(t("en", "record.changeMedicationFailed"));
    }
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
    <main className="mx-auto max-w-3xl px-4 py-8">
      <div className="flex items-baseline justify-between">
        <Heading level={1}>Health</Heading>
        <a href="/home" className="text-xs text-zinc-500 underline">
          Home
        </a>
      </div>
      <Text emphasis="secondary" className="mt-2">
        Your medications and conditions.
      </Text>
      {error ? (
        <Text role="alert" emphasis="error" className="mt-4 text-sm">
          {error}
        </Text>
      ) : null}

      {/* Medications */}
      <Card className="mt-6">
        <div className="flex items-center justify-between">
          <Heading level={3}>Medications ({meds.filter(isCurrent).length} active)</Heading>
          <button
            onClick={() => showMedForm(!showAddMed)}
            className="text-xs text-zinc-500 underline"
          >
            {showAddMed ? "Cancel" : "Add"}
          </button>
        </div>

        {showAddMed ? (
          <form onSubmit={onAddMed} className="mt-3 flex flex-col gap-2">
            <label htmlFor="medication-name" className="text-sm font-medium">
              {t("en", "health.name")}
            </label>
            <input
              id="medication-name"
              placeholder="e.g. Levothyroxine"
              value={medName}
              onChange={(e) => setMedName(e.target.value)}
              required
              className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            />
            <label htmlFor="medication-dose" className="text-sm font-medium">
              {t("en", "health.dose")}
            </label>
            <input
              id="medication-dose"
              placeholder="e.g. 50 mcg"
              value={medDoseText}
              onChange={(e) => setMedDoseText(e.target.value)}
              className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            />
            <label htmlFor="medication-frequency" className="text-sm font-medium">
              {t("en", "health.frequency")}
            </label>
            <input
              id="medication-frequency"
              placeholder="e.g. once daily"
              value={medFrequency}
              onChange={(e) => setMedFrequency(e.target.value)}
              className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            />
            <label htmlFor="medication-reason" className="text-sm font-medium">
              {t("en", "health.reason")}
            </label>
            <input
              id="medication-reason"
              placeholder="e.g. Hashimoto's"
              value={medReason}
              onChange={(e) => setMedReason(e.target.value)}
              className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            />
            <button
              type="submit"
              className="rounded-md bg-zinc-900 px-3 py-2 text-sm font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900"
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
              <li key={m.id} className="flex items-center justify-between">
                <span>
                  {m.name}
                  {m.doseText ? <span className="text-zinc-500"> · {m.doseText}</span> : null}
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
                    onClick={() => void onDeleteMed(m.id)}
                    className="text-xs text-zinc-500 underline"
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
        <div className="flex items-center justify-between">
          <Heading level={3}>Conditions ({conditions.filter(isCurrent).length} active)</Heading>
          <button
            onClick={() => showConditionForm(!showAddCondition)}
            className="text-xs text-zinc-500 underline"
          >
            {showAddCondition ? "Cancel" : "Add"}
          </button>
        </div>

        {showAddCondition ? (
          <form onSubmit={onAddCondition} className="mt-3 flex flex-col gap-2">
            <label htmlFor="condition-name" className="text-sm font-medium">
              {t("en", "health.name")}
            </label>
            <input
              id="condition-name"
              placeholder="e.g. Hashimoto's thyroiditis"
              value={condName}
              onChange={(e) => setCondName(e.target.value)}
              required
              className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            />
            <label htmlFor="condition-severity" className="text-sm font-medium">
              {t("en", "health.severity")}
            </label>
            <select
              id="condition-severity"
              value={condSeverity}
              onChange={(e) => setCondSeverity(e.target.value)}
              className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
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
              className="rounded-md bg-zinc-900 px-3 py-2 text-sm font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900"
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
              <li key={c.id}>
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
