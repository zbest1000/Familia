"use client";

import { t } from "@familia/copy";
import { TEXT_LIMITS } from "@familia/domain";
import { isForbidden, type ProposedFamily } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useEffect, useState, type FormEvent, type ReactNode, type Ref } from "react";

import { api } from "@/lib/api";
import { Field, type FieldProblem, findProblem, goToProblem } from "@/lib/field";
import { LoadFailed } from "@/lib/load-failed";
import { type Note, PrivateNotes } from "@/lib/private-notes";
import { ProposedFamilies } from "@/lib/proposed-families";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { whyFailed } from "@/lib/why-failed";

type Relationship = Awaited<ReturnType<typeof api.listRelationships>>[number];
type Person = Relationship["relatedUser"];
type Everything = { relationships: Relationship[]; proposed: ProposedFamily[]; notes: Note[] };
type HasLeft = (person: Person) => Promise<boolean>;

const ALERT_KINDS = [
  "general_health_update",
  "hereditary_risk",
  "wellness_trend",
  "emergency",
] as const;
type AlertKind = (typeof ALERT_KINDS)[number];

const FIELD = "w-full min-w-0 rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm";
const MAIN_BUTTON =
  "min-h-11 rounded-md bg-zinc-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50";
const BUTTON = "min-h-11 rounded-md border border-zinc-300 px-3 py-2 text-sm";

export default function FamilyPage() {
  const [all, setAll] = useState<Everything | null>(null);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLElement>();

  useEffect(() => void refresh(), []);

  async function refresh() {
    setFailed(false);
    try {
      const [relationships, proposed, notes] = await Promise.all([
        api.listRelationships(),
        api.proposedFamilies(),
        api.listNotes(),
      ]);
      setAll({ relationships, proposed, notes });
      return relationships;
    } catch {
      setFailed(true);
      return null;
    }
  }

  /** An alert was refused. Whether that is because the other person has left. */
  async function hasLeft({ id, firstName }: Person): Promise<boolean> {
    setError(null);
    setSaid(null);
    const relationships = await refresh();
    if (!relationships || relationships.some((r) => r.relatedUser.id === id)) return false;
    setError(t("en", "family.alert.notConnected", { name: firstName }));
    refocus();
    return true;
  }

  /** Someone answered a proposed family, or deleted a note. */
  async function onDone(problem: string | null, done: string | null) {
    setError(problem);
    setSaid(done);
    refocus();
    await refresh();
  }

  if (failed) {
    return (
      <Page>
        <LoadFailed
          className="mt-6"
          message={t("en", "family.loadFailed")}
          onRetry={() => void refresh()}
        />
      </Page>
    );
  }
  if (!all) {
    return (
      <Page>
        <Text emphasis="secondary" className="mt-2">
          {t("en", "state.loading")}
        </Text>
      </Page>
    );
  }

  const { relationships, proposed, notes } = all;
  return (
    <Page ref={area}>
      <Text emphasis="secondary" className="mt-2">
        {t("en", "family.intro")} {t("en", "family.connecting")}
      </Text>
      <Said failed>{error}</Said>
      <Said>{said}</Said>

      {relationships.length === 0 ? (
        proposed.length === 0 && (
          <Card className="mt-6">
            <Heading level={2} className="!text-xl">
              {t("en", "family.empty")}
            </Heading>
          </Card>
        )
      ) : (
        <ul className="mt-6 space-y-3">
          {relationships.map((r) => (
            <li key={r.id}>
              <Relative relationship={r} hasLeft={hasLeft} />
            </li>
          ))}
        </ul>
      )}

      {proposed.length > 0 ? (
        <ProposedFamilies families={proposed} onDone={(...said) => void onDone(...said)} />
      ) : null}
      {notes.length > 0 ? (
        <PrivateNotes notes={notes} onDone={(...said) => void onDone(...said)} />
      ) : null}
    </Page>
  );
}

function Page({ ref, children }: { ref?: Ref<HTMLElement>; children: ReactNode }) {
  return (
    <main ref={ref} className="mx-auto max-w-3xl px-4 py-8">
      <Heading level={1}>{t("en", "nav.family")}</Heading>
      <Text emphasis="secondary" className="mt-2">
        {t("en", "family.intro")}
      </Text>
      <Link href="/inbox" className="mt-2 inline-flex min-h-11 items-center text-sm underline">
        {t("en", "family.inbox")}
      </Link>
      {children}
    </main>
  );
}

function Relative({ relationship: r, hasLeft }: { relationship: Relationship; hasLeft: HasLeft }) {
  const [writing, setWriting] = useState(false);
  /** Then there is nothing left to cancel. */
  const [sent, setSent] = useState(false);
  const person = r.relatedUser;
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-48 break-words">
          <Text>
            <strong>{[person.firstName, person.lastName].filter(Boolean).join(" ")}</strong>
          </Text>
          {r.type === "not_said" ? null : (
            <Text emphasis="secondary" className="text-sm">
              {t("en", `relationship.${r.type}`)}
            </Text>
          )}
          {r.biologicalLink ? (
            <Text emphasis="secondary" className="text-xs">
              {t("en", "family.youSaidByBlood")}
            </Text>
          ) : null}
          {r.doNotAlert ? (
            <Text emphasis="secondary" className="text-xs">
              {t("en", "family.alertsOff")}
            </Text>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {!r.doNotAlert ? (
            <button
              onClick={() => {
                setWriting(!writing);
                setSent(false);
              }}
              className={BUTTON}
            >
              {t(
                "en",
                !writing ? "family.alert.open" : sent ? "family.alert.close" : "family.cancel",
              )}
            </button>
          ) : null}
        </div>
      </div>
      {writing ? <AlertForm id={r.id} person={person} hasLeft={hasLeft} onSent={setSent} /> : null}
    </Card>
  );
}

function AlertForm({
  id,
  person,
  hasLeft,
  onSent,
}: {
  id: string;
  person: Person;
  hasLeft: HasLeft;
  /** False again when they start to write another one. */
  onSent: (sent: boolean) => void;
}) {
  const [kind, setKind] = useState<AlertKind | "">("");
  const [topic, setTopic] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLFormElement>();

  function onEdit() {
    setProblem(null);
    setSaid(null);
    onSent(false);
  }

  async function onSend(e: FormEvent) {
    e.preventDefault();
    if (!kind) return;
    const found = findProblem([
      {
        id: `topic-${id}`,
        label: t("en", "family.alert.topic"),
        value: topic,
        limit: TEXT_LIMITS.alertTopic,
        needed: t("en", "family.alert.noTopic"),
      },
    ]);
    setError(null);
    setSaid(null);
    setProblem(found);
    if (found) return goToProblem(found);
    const opener = document.activeElement;
    setBusy(true);
    try {
      await api.sendAlert({
        type: kind,
        topic: topic.trim(),
        recipientUserIds: [person.id],
        disclosureMode: "identified",
      });
      setKind("");
      setTopic("");
      setSaid(t("en", "family.alert.sent"));
      onSent(true);
      refocus();
    } catch (err) {
      if (isForbidden(err) && (await hasLeft(person))) return;
      setError(whyFailed(err, t("en", "family.alert.failed")));
      refocus(opener);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form ref={area} onSubmit={(e) => void onSend(e)} className="mt-4 flex flex-col gap-2">
      <label htmlFor={`kind-${id}`} className="text-sm font-medium">
        {t("en", "family.alert.kind")}
      </label>
      <select
        id={`kind-${id}`}
        required
        value={kind}
        onChange={(e) => {
          setKind(e.target.value as AlertKind | "");
          onEdit();
        }}
        className={FIELD}
      >
        <option value="">{t("en", "family.alert.choose")}</option>
        {ALERT_KINDS.map((k) => (
          <option key={k} value={k}>
            {t("en", `alertKind.${k}`)}
          </option>
        ))}
      </select>
      {kind === "hereditary_risk" ? (
        <Text role="status" className="text-sm">
          {t("en", "family.alert.hereditary")}
        </Text>
      ) : null}
      <Field
        id={`topic-${id}`}
        label={t("en", "family.alert.topic")}
        required
        value={topic}
        onChange={(text) => {
          setTopic(text);
          onEdit();
        }}
        problem={problem}
      />
      <Text emphasis="secondary" className="text-sm">
        {t("en", "family.alert.whatTheySee")} {t("en", "family.alert.howItArrives")}
      </Text>
      <button type="submit" disabled={busy} className={MAIN_BUTTON}>
        {t("en", busy ? "family.alert.sending" : "family.alert.send")}
      </button>
      {error ? (
        <Text role="alert" emphasis="error" className="text-sm">
          {error}
        </Text>
      ) : null}
      <Said className="">{said}</Said>
    </form>
  );
}
