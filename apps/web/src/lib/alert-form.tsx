"use client";

import { t } from "@familia/copy";
import { TEXT_LIMITS } from "@familia/domain";
import { alertLimit, type FamilyPerson, isForbidden } from "@familia/sdk";
import { Text } from "@familia/ui-web";
import { type FormEvent, useState } from "react";

import { api } from "@/lib/api";
import { MAIN_BUTTON, SECOND_BUTTON } from "@/lib/buttons";
import { useDraft } from "@/lib/drafts";
import { Field, type FieldProblem, findProblem, goToProblem, Labelled } from "@/lib/field";
import { fullName } from "@/lib/names";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { useSaving } from "@/lib/saving";
import { whyNotSurelySaved } from "@/lib/why-failed";

const KINDS = ["general_health_update", "hereditary_risk", "wellness_trend", "emergency"] as const;
type Draft = { kind: (typeof KINDS)[number] | ""; topic: string; to: string[] };
const NOTHING: Draft = { kind: "", topic: "", to: [] };

/** Writes one alert to people from this person's families. Nobody is chosen in advance. */
export function AlertForm({
  people,
  onChanged,
}: {
  people: FamilyPerson[];
  /** Someone they chose can't get it any more. */
  onChanged: () => void;
}) {
  const [draft, setDraft, forget] = useDraft<Draft>("alert", NOTHING);
  const { busy, begin, end, draftIdOfSame, endDraft, isHere, tell } = useSaving("alert");
  const [opened, setOpened] = useState(false);
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  const isOpen = opened || busy || draft !== NOTHING;
  // Someone may have left since they were chosen.
  const to = draft.to.filter((id) => people.some(({ userId }) => userId === id));

  function edit(some: Partial<Draft>) {
    setDraft({ ...draft, ...some });
    setProblem(null);
    setSaid(null);
  }

  /** The first thing that is missing. */
  function missing(): FieldProblem | null {
    if (!draft.kind) return { id: "alert-kind", message: t("en", "family.alert.noKind") };
    if (to.length === 0) return { id: "alert-to", message: t("en", "family.alert.nobody") };
    return findProblem([
      {
        id: "alert-topic",
        label: t("en", "family.alert.topic"),
        value: draft.topic,
        limit: TEXT_LIMITS.alertTopic,
        needed: t("en", "family.alert.noTopic"),
      },
    ]);
  }

  async function onSend(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaid(null);
    const found = missing();
    setProblem(found);
    if (found) return goToProblem(found);
    if (!draft.kind || !begin()) return;
    const opener = document.activeElement;
    let sent = false;
    const wasOnline = navigator.onLine;
    try {
      const { recipients, skipped } = await api.sendAlert({
        type: draft.kind,
        topic: draft.topic.trim(),
        recipientUserIds: to,
        disclosureMode: "identified",
        // Going by whom they chose: someone who has left since doesn't make it another alert.
        draftId: draftIdOfSame({ ...draft, topic: draft.topic.trim(), to: [...draft.to].sort() }),
      });
      sent = true;
      forget();
      const done =
        skipped.length > 0
          ? t("en", "family.alert.sentToSome", {
              count: recipients.length,
              all: recipients.length + skipped.length,
            })
          : t("en", "family.alert.sent");
      if (!isHere()) tell({ text: done });
      setOpened(false);
      setSaid(done);
      refocus();
      if (skipped.length > 0) onChanged();
    } catch (err) {
      const limit = await alertLimit(err);
      const why = isForbidden(err)
        ? t("en", "family.alert.notConnected")
        : limit
          ? [limit.message, draft.kind === "emergency" && t("en", "family.alert.phoneInstead")]
              .filter(Boolean)
              .join(" ")
          : whyNotSurelySaved(err, {
              wasOnline,
              failed: t("en", "family.alert.failed"),
              unsure: t("en", "family.alert.unsure"),
            });
      if (!isHere()) {
        // On any page, so without a name.
        tell({ failed: true, text: why, page: { href: "/family", name: t("en", "nav.family") } });
      }
      const full = people.filter(({ userId }) => limit?.recipientUserIds.includes(userId));
      const names = full.map(fullName).join(", ");
      const isClear = full.length === 0 || to.length === 1;
      setError(isClear ? why : `${why} ${t("en", "family.alert.leaveOut", { names })}`);
      refocus(opener);
      if (isForbidden(err)) onChanged();
    } finally {
      end(sent);
    }
  }

  if (people.length === 0) {
    return (
      <div ref={area}>
        <Said className="mb-3">{said}</Said>
        <Said failed className="mb-3">
          {error}
        </Said>
        <Text emphasis="secondary" className="text-sm">
          {t("en", "family.alerts.nobody")}
        </Text>
      </div>
    );
  }
  if (!isOpen) {
    return (
      <div ref={area} className="flex flex-col items-start gap-3">
        <Said className="">{said}</Said>
        <button
          type="button"
          onClick={() => {
            setSaid(null);
            setOpened(true);
            refocus();
          }}
          className={SECOND_BUTTON}
        >
          {t("en", "family.alert.open")}
        </button>
      </div>
    );
  }
  const nobody = problem?.id === "alert-to";
  return (
    <div ref={area}>
      <form noValidate onSubmit={(e) => void onSend(e)}>
        <fieldset disabled={busy} className="flex min-w-0 flex-col gap-4">
          <Labelled id="alert-kind" label={t("en", "family.alert.kind")} problem={problem}>
            {(box) => (
              <select
                {...box}
                data-focus
                value={draft.kind}
                onChange={(e) => edit({ kind: e.target.value as Draft["kind"] })}
              >
                <option value="">{t("en", "family.choose")}</option>
                {KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {t("en", `alertKind.${kind}`)}
                  </option>
                ))}
              </select>
            )}
          </Labelled>
          {draft.kind === "hereditary_risk" ? (
            <Text role="status" className="text-sm">
              {t("en", "family.alert.hereditary")}
            </Text>
          ) : null}
          <fieldset
            id="alert-to"
            tabIndex={-1}
            aria-describedby={nobody ? "alert-to-problem" : undefined}
            className="min-w-0 outline-none"
          >
            <legend className="text-sm font-medium">{t("en", "family.alert.to")}</legend>
            {people.map((person) => (
              <label
                key={person.userId}
                className="flex min-h-11 items-center gap-3 break-words text-sm"
              >
                <input
                  type="checkbox"
                  checked={to.includes(person.userId)}
                  onChange={(e) =>
                    edit({
                      to: e.target.checked
                        ? [...to, person.userId]
                        : to.filter((id) => id !== person.userId),
                    })
                  }
                  className="h-5 w-5 shrink-0"
                />
                <span className="min-w-0">{fullName(person)}</span>
              </label>
            ))}
            {nobody ? (
              <Text id="alert-to-problem" role="alert" emphasis="error" className="text-sm">
                {problem.message}
              </Text>
            ) : null}
          </fieldset>
          <Field
            id="alert-topic"
            label={t("en", "family.alert.topic")}
            value={draft.topic}
            onChange={(topic) => edit({ topic })}
            problem={problem}
          />
          <Text emphasis="secondary" className="text-sm">
            {t("en", "family.alert.whatTheySee")} {t("en", "family.alert.howItArrives")}
          </Text>
          <div className="flex flex-wrap items-end gap-3">
            <button type="submit" className={MAIN_BUTTON}>
              {t("en", busy ? "family.alert.sending" : "family.alert.send")}
            </button>
            <button
              type="button"
              onClick={() => {
                forget();
                endDraft();
                setOpened(false);
                setProblem(null);
                setError(null);
              }}
              className={SECOND_BUTTON}
            >
              {t("en", "action.cancel")}
            </button>
          </div>
        </fieldset>
        <Said failed>{error}</Said>
      </form>
    </div>
  );
}
