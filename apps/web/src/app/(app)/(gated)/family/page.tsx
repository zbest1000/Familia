"use client";

import { t } from "@familia/copy";
import { RelationshipType, TEXT_LIMITS } from "@familia/domain";
import { isConflict, isForbidden, isNotFound } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useEffect, useState, type FormEvent, type ReactNode, type Ref } from "react";

import { api } from "@/lib/api";
import { BloodQuestion, saidByBlood, type BloodAnswer } from "@/lib/blood-question";
import { Field, type FieldProblem, findProblem, goToProblem } from "@/lib/field";
import { LoadFailed } from "@/lib/load-failed";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { whyFailed } from "@/lib/why-failed";

type Relationship = Awaited<ReturnType<typeof api.listRelationships>>[number];
type Person = NonNullable<Relationship["relatedUser"]>;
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
  const [relationships, setRelationships] = useState<Relationship[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLElement>();

  useEffect(() => void refresh(), []);

  async function refresh() {
    setFailed(false);
    try {
      const all = await api.listRelationships();
      setRelationships(all);
      return all;
    } catch {
      setFailed(true);
      return null;
    }
  }

  /** An alert was refused. Whether that is because the other person has left. */
  async function hasLeft({ id, firstName }: Person): Promise<boolean> {
    setError(null);
    setSaid(null);
    const all = await refresh();
    if (!all || all.some((r) => r.relatedUser?.id === id)) return false;
    setError(t("en", "family.alert.notConnected", { name: firstName }));
    refocus();
    return true;
  }

  async function onRemove({ id, relatedUser }: Relationship) {
    const another = relationships?.some(
      (r) => r.id !== id && relatedUser && r.relatedUser?.id === relatedUser.id,
    );
    const question = relatedUser
      ? t("en", another ? "family.removeOneConfirm" : "family.removeConfirm", {
          name: relatedUser.firstName,
        })
      : t("en", "family.removeEntryConfirm");
    if (!confirm(question)) return;
    setError(null);
    setSaid(null);
    try {
      await api.removeRelationship(id);
    } catch (err) {
      setError(whyFailed(err, t("en", "family.removeFailed")));
      return;
    }
    setSaid(
      relatedUser
        ? t("en", "family.removed", { name: relatedUser.firstName })
        : t("en", "family.entryRemoved"),
    );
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
  if (!relationships) {
    return (
      <Page>
        <Text emphasis="secondary" className="mt-2">
          {t("en", "state.loading")}
        </Text>
      </Page>
    );
  }

  return (
    <Page ref={area}>
      <Said failed>{error}</Said>
      <Said>{said}</Said>

      {relationships.length === 0 ? (
        <Card className="mt-6">
          <Heading level={2} className="!text-xl">
            {t("en", "family.empty")}
          </Heading>
          <Text emphasis="secondary" className="mt-1">
            {t("en", "family.emptyIntro")}
          </Text>
        </Card>
      ) : (
        <>
          <ul className="mt-6 space-y-3">
            {relationships.map((r) => (
              <li key={r.id}>
                <Relative relationship={r} hasLeft={hasLeft} onRemove={() => void onRemove(r)} />
              </li>
            ))}
          </ul>
          <Text emphasis="secondary" className="mt-3 text-xs">
            {t("en", "family.changeBlood")}
          </Text>
        </>
      )}

      <Invite onAnswered={() => void refresh()} />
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

function Relative({
  relationship: r,
  hasLeft,
  onRemove,
}: {
  relationship: Relationship;
  hasLeft: HasLeft;
  onRemove: () => void;
}) {
  const [writing, setWriting] = useState(false);
  /** Then there is nothing left to cancel. */
  const [sent, setSent] = useState(false);
  // No name: the other person left, or never had this relationship on their side.
  const person = r.relatedUser;
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-48 break-words">
          <Text>
            <strong>
              {person
                ? [person.firstName, person.lastName].filter(Boolean).join(" ")
                : t("en", "family.notConnected")}
            </strong>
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
          {!person ? (
            <Text emphasis="secondary" className="text-xs">
              {t("en", "family.notConnectedIntro")}
            </Text>
          ) : r.doNotAlert ? (
            <Text emphasis="secondary" className="text-xs">
              {t("en", "family.alertsOff")}
            </Text>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {person && !r.doNotAlert ? (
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
          <button onClick={onRemove} className={BUTTON}>
            {t("en", "family.remove")}
          </button>
        </div>
      </div>
      {writing && person ? (
        <AlertForm id={r.id} person={person} hasLeft={hasLeft} onSent={setSent} />
      ) : null}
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
        <option value="">{t("en", "family.invite.choose")}</option>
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

function Invite({ onAnswered }: { onAnswered: () => void }) {
  const [step, setStep] = useState<"closed" | "asking" | "link">("closed");
  const [said, setSaid] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  function onClose(why: string | null) {
    setStep("closed");
    setSaid(why);
    refocus();
  }

  return (
    <Card className="mt-6">
      <div ref={area}>
        {/* First, so that it gets the focus before the button does. */}
        <Said className="mb-3">{said}</Said>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Heading level={2} className="!text-xl">
            {t("en", "family.invite")}
          </Heading>
          {/* With a link, "Cancel" could mean the link too. The form has its own buttons. */}
          {step === "link" ? null : (
            <button
              data-focus
              onClick={() => {
                setStep(step === "closed" ? "asking" : "closed");
                setSaid(null);
              }}
              className={BUTTON}
            >
              {t("en", step === "closed" ? "family.invite.open" : "family.cancel")}
            </button>
          )}
        </div>
        <Text emphasis="secondary" className="mt-2 text-sm">
          {t("en", "family.connecting")}
        </Text>
        {/* A new form each time, so that it starts empty. */}
        {step === "closed" ? null : (
          <InviteForm onMade={() => setStep("link")} onClose={onClose} onAnswered={onAnswered} />
        )}
      </div>
    </Card>
  );
}

type InviteFormProps = {
  onMade: () => void;
  /** With what to say, if there is anything. */
  onClose: (why: string | null) => void;
  /** Someone may be connected now. */
  onAnswered: () => void;
};

function InviteForm({ onMade, onClose, onAnswered }: InviteFormProps) {
  const [relationship, setRelationship] = useState<RelationshipType | "">("");
  const [blood, setBlood] = useState<BloodAnswer>("");
  const [invite, setInvite] = useState<{ id: string; link: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean | null>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    if (!relationship) return;
    const opener = document.activeElement;
    setBusy(true);
    setError(null);
    const proposedBiologicalLink = saidByBlood(blood);
    try {
      const { id, token } = await api.createInvite({
        proposedRelationship: relationship,
        ...(proposedBiologicalLink === undefined ? {} : { proposedBiologicalLink }),
      });
      setInvite({ id, link: `${window.location.origin}/accept/${token}` });
      onMade();
    } catch (err) {
      setError(whyFailed(err, t("en", "family.invite.failed")));
    } finally {
      setBusy(false);
      refocus(opener);
    }
  }

  async function onCopy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  async function onRevoke(id: string) {
    const opener = document.activeElement;
    setBusy(true);
    setError(null);
    try {
      await api.revokeInvite(id);
      onClose(t("en", "family.invite.cancelled"));
    } catch (err) {
      if (isConflict(err) || isNotFound(err)) {
        onClose(t("en", "family.invite.over"));
        onAnswered();
        return;
      }
      // Without an answer we don't know, so this must not sound as if the link had ended.
      setError(whyFailed(err, t("en", "family.invite.cancelFailed")));
      setBusy(false);
      refocus(opener);
    }
  }

  if (invite) {
    return (
      <div
        ref={area}
        className="mt-4 rounded-md border border-zinc-200 bg-zinc-50 p-3 text-sm dark:border-zinc-700 dark:bg-zinc-900"
      >
        <Text role="status" data-focus tabIndex={-1} className="outline-none">
          {t("en", "family.invite.linkIntro")}
        </Text>
        <Text className="mt-2 break-all font-mono text-xs">{invite.link}</Text>
        <div className="mt-3 flex flex-wrap gap-2">
          <button onClick={() => void onCopy(invite.link)} className={BUTTON}>
            {t("en", "family.invite.copy")}
          </button>
          <button onClick={() => onClose(null)} className={BUTTON}>
            {t("en", "family.invite.done")}
          </button>
          <button disabled={busy} onClick={() => void onRevoke(invite.id)} className={BUTTON}>
            {t("en", busy ? "family.invite.cancelling" : "family.invite.cancel")}
          </button>
        </div>
        {error ? (
          <Text role="alert" emphasis="error" className="mt-2">
            {error}
          </Text>
        ) : null}
        {copied === null ? null : (
          <Text role="status" className="mt-2">
            {t("en", copied ? "family.invite.copied" : "family.invite.copyFailed")}
          </Text>
        )}
      </div>
    );
  }
  return (
    <form onSubmit={(e) => void onCreate(e)} className="mt-4 flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <label htmlFor="invite-relationship" className="text-sm font-medium">
          {t("en", "family.invite.relationship")}
        </label>
        <select
          id="invite-relationship"
          required
          aria-describedby="invite-relationship-hint"
          value={relationship}
          onChange={(e) => setRelationship(e.target.value as RelationshipType | "")}
          className={FIELD}
        >
          <option value="">{t("en", "family.invite.choose")}</option>
          {RelationshipType.options.map((type) => (
            <option key={type} value={type}>
              {t("en", `relationship.${type}`)}
            </option>
          ))}
        </select>
        <Text id="invite-relationship-hint" emphasis="secondary" className="text-xs">
          {t("en", "family.invite.relationshipHint")}
        </Text>
      </div>
      <BloodQuestion value={blood} onChange={setBlood} />
      {error ? (
        <Text role="alert" emphasis="error" className="text-sm">
          {error}
        </Text>
      ) : null}
      <button type="submit" disabled={busy} className={MAIN_BUTTON}>
        {t("en", busy ? "family.invite.making" : "family.invite.makeLink")}
      </button>
    </form>
  );
}
