"use client";

import { t } from "@familia/copy";
import { RelationshipType } from "@familia/domain";
import { isForbidden } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";

import { api } from "@/lib/api";
import { BloodQuestion, saidByBlood, type BloodAnswer } from "@/lib/blood-question";
import { LoadFailed } from "@/lib/load-failed";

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

const FIELD = "rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm";
const MAIN_BUTTON =
  "rounded-md bg-zinc-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50";
const BUTTON = "rounded-md border border-zinc-300 px-3 py-2 text-sm";

export default function FamilyPage() {
  const [relationships, setRelationships] = useState<Relationship[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    const all = await refresh();
    if (!all || all.some((r) => r.relatedUser?.id === id)) return false;
    setError(t("en", "family.alert.notConnected", { name: firstName }));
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
    try {
      await api.removeRelationship(id);
    } catch {
      setError(t("en", "family.removeFailed"));
      return;
    }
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
    <Page>
      <Text emphasis="secondary" className="mt-2">
        {t("en", "family.intro")}
      </Text>
      {error ? (
        <Text role="alert" emphasis="error" className="mt-4 text-sm">
          {error}
        </Text>
      ) : null}

      {relationships.length === 0 ? (
        <Card className="mt-6">
          <Heading level={3}>{t("en", "family.empty")}</Heading>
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

      <Invite />
    </Page>
  );
}

function Page({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <div className="flex items-baseline justify-between">
        <Heading level={1}>{t("en", "nav.family")}</Heading>
        <a href="/home" className="text-xs text-zinc-500 underline">
          {t("en", "nav.home")}
        </a>
      </div>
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
        <div className="flex gap-2">
          {person && !r.doNotAlert ? (
            <button onClick={() => setWriting(!writing)} className={BUTTON}>
              {t("en", writing ? "family.cancel" : "family.alert.open")}
            </button>
          ) : null}
          <button onClick={onRemove} className={BUTTON}>
            {t("en", "family.remove")}
          </button>
        </div>
      </div>
      {writing && person ? <AlertForm id={r.id} person={person} hasLeft={hasLeft} /> : null}
    </Card>
  );
}

function AlertForm({ id, person, hasLeft }: { id: string; person: Person; hasLeft: HasLeft }) {
  const [kind, setKind] = useState<AlertKind | "">("");
  const [topic, setTopic] = useState("");
  const [state, setState] = useState<"writing" | "noTopic" | "sending" | "sent" | "failed">(
    "writing",
  );

  async function onSend(e: FormEvent) {
    e.preventDefault();
    if (!kind) return;
    if (!topic.trim()) return setState("noTopic");
    setState("sending");
    try {
      await api.sendAlert({
        type: kind,
        topic: topic.trim(),
        recipientUserIds: [person.id],
        disclosureMode: "identified",
      });
      setKind("");
      setTopic("");
      setState("sent");
    } catch (err) {
      if (isForbidden(err) && (await hasLeft(person))) return;
      setState("failed");
    }
  }

  return (
    <form onSubmit={(e) => void onSend(e)} className="mt-4 flex flex-col gap-2">
      <label htmlFor={`kind-${id}`} className="text-sm font-medium">
        {t("en", "family.alert.kind")}
      </label>
      <select
        id={`kind-${id}`}
        required
        value={kind}
        onChange={(e) => setKind(e.target.value as AlertKind | "")}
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
      <label htmlFor={`topic-${id}`} className="text-sm font-medium">
        {t("en", "family.alert.topic")}
      </label>
      <input
        id={`topic-${id}`}
        required
        maxLength={300}
        value={topic}
        onChange={(e) => {
          setTopic(e.target.value);
          if (state === "noTopic") setState("writing");
        }}
        className={FIELD}
      />
      {state === "noTopic" ? (
        <Text role="alert" emphasis="error" className="text-sm">
          {t("en", "family.alert.noTopic")}
        </Text>
      ) : null}
      <Text emphasis="secondary" className="text-sm">
        {t("en", "family.alert.whatTheySee")} {t("en", "family.alert.howItArrives")}
      </Text>
      <button type="submit" disabled={state === "sending"} className={MAIN_BUTTON}>
        {t("en", state === "sending" ? "family.alert.sending" : "family.alert.send")}
      </button>
      {state === "failed" ? (
        <Text role="alert" emphasis="error" className="text-sm">
          {t("en", "family.alert.failed")}
        </Text>
      ) : null}
      {state === "sent" ? (
        <Text role="status" className="text-sm">
          {t("en", "family.alert.sent")}
        </Text>
      ) : null}
    </form>
  );
}

function Invite() {
  const [open, setOpen] = useState(false);
  return (
    <Card className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Heading level={3}>{t("en", "family.invite")}</Heading>
        <button onClick={() => setOpen(!open)} className={BUTTON}>
          {t("en", open ? "family.cancel" : "family.invite.open")}
        </button>
      </div>
      <Text emphasis="secondary" className="mt-2 text-sm">
        {t("en", "family.connecting")}
      </Text>
      {/* A new form each time, so that it starts empty. */}
      {open ? <InviteForm /> : null}
    </Card>
  );
}

function InviteForm() {
  const [relationship, setRelationship] = useState<RelationshipType | "">("");
  const [blood, setBlood] = useState<BloodAnswer>("");
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState<boolean | null>(null);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    if (!relationship) return;
    setBusy(true);
    setFailed(false);
    const proposedBiologicalLink = saidByBlood(blood);
    try {
      const { token } = await api.createInvite({
        proposedRelationship: relationship,
        ...(proposedBiologicalLink === undefined ? {} : { proposedBiologicalLink }),
      });
      setLink(`${window.location.origin}/accept/${token}`);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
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

  if (link) {
    return (
      <div className="mt-4 rounded-md border border-zinc-200 bg-zinc-50 p-3 text-sm">
        <Text>{t("en", "family.invite.linkIntro")}</Text>
        <Text className="mt-2 break-all font-mono text-xs">{link}</Text>
        <button onClick={() => void onCopy(link)} className={`mt-3 ${BUTTON}`}>
          {t("en", "family.invite.copy")}
        </button>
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
      {failed ? (
        <Text role="alert" emphasis="error" className="text-sm">
          {t("en", "family.invite.failed")}
        </Text>
      ) : null}
      <button type="submit" disabled={busy} className={MAIN_BUTTON}>
        {t("en", busy ? "family.invite.making" : "family.invite.makeLink")}
      </button>
    </form>
  );
}
