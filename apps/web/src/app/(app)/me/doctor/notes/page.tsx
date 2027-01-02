"use client";

import { t } from "@familia/copy";
import { type DoctorNote, looksSensitive } from "@familia/domain";
import { noteRowsOf, noteTextsOf } from "@familia/records";
import { healthProfileProblem } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import { AskFirst } from "@/lib/ask-first";
import { SECOND_BUTTON } from "@/lib/buttons";
import { useDates } from "@/lib/dates";
import { recordOf } from "@/lib/doctor/words";
import { LoadFailed } from "@/lib/load-failed";
import { SensitiveSwitch } from "@/lib/records/sensitive-switch";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { whyNotSaved } from "@/lib/why-failed";

/** What doctors wrote, to check. Only what the person accepts becomes a record. */
export default function DoctorNotesPage() {
  const { area, refocus } = useRefocus<HTMLElement>();
  const [notes, setNotes] = useState<DoctorNote[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [said, setSaid] = useState<string | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setNotes(await api.doctorNotes());
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => void load(), [load]);

  function onChanged(next: DoctorNote) {
    setNotes((now) => now?.map((one) => (one.id === next.id ? next : one)) ?? null);
    setSaid(t("en", next.state === "added" ? "doctor.note.added" : "doctor.note.kept"));
    refocus();
  }
  function onGone(id: string) {
    setNotes((now) => now?.filter((one) => one.id !== id) ?? null);
    setSaid(t("en", "doctor.note.dismissed"));
    refocus();
  }

  const parts = [
    { title: "doctor.inbox.toCheck", all: notes?.filter(({ state }) => state === "waiting") },
    { title: "doctor.inbox.done", all: notes?.filter(({ state }) => state !== "waiting") },
  ] as const;
  return (
    <main ref={area} className="mx-auto max-w-2xl px-4 py-8">
      <Heading level={1}>{t("en", "doctor.inbox")}</Heading>
      <Text className="mt-2">{t("en", "doctor.inbox.intro")}</Text>
      <Said>{said}</Said>
      {failed ? (
        <LoadFailed
          className="mt-6"
          message={t("en", "doctor.loadFailed")}
          onRetry={() => void load()}
        />
      ) : null}
      {!notes && !failed ? <Text className="mt-6">{t("en", "state.loading")}</Text> : null}
      {notes?.length === 0 ? <Text className="mt-6">{t("en", "doctor.inbox.none")}</Text> : null}
      {parts.map(({ title, all = [] }) =>
        all.length > 0 ? (
          <section key={title} aria-labelledby={title}>
            <Heading level={2} id={title} className="mt-8 !text-xl">
              {t("en", title)}
            </Heading>
            <ul className="mt-3 flex flex-col gap-4">
              {all.map((note) => (
                <li key={note.id}>
                  <Note note={note} onChanged={onChanged} onGone={onGone} />
                </li>
              ))}
            </ul>
          </section>
        ) : null,
      )}
      <Link href="/me/doctor" className="mt-6 inline-flex min-h-11 items-center underline">
        {t("en", "doctor.title")}
      </Link>
    </main>
  );
}

function Note({
  note,
  onChanged,
  onGone,
}: {
  note: DoctorNote;
  onChanged: (next: DoctorNote) => void;
  onGone: (id: string) => void;
}) {
  const { locale, moment } = useDates();
  const { id, doctorName, kind, state, content, createdAt } = note;
  const isSuggestion = kind !== "note";
  // A measurement has no such setting.
  const canBeSensitive = isSuggestion && kind !== "measurement";
  const suggested = canBeSensitive && content !== null && looksSensitive(...noteTextsOf(content));
  const [sensitive, setSensitive] = useState(suggested);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const record = recordOf(note);

  async function onAccept() {
    setBusy(true);
    setError(null);
    try {
      onChanged(await api.acceptDoctorNote(id, sensitive));
    } catch (err) {
      setError(
        (await healthProfileProblem(err)) === "too_many_entries"
          ? t("en", "doctor.note.tooManyMeasurements")
          : whyNotSaved(err, t("en", "doctor.note.failed")),
      );
      setBusy(false);
    }
  }

  const isAdded = state === "added";
  const isWaiting = state === "waiting";
  return (
    <Card className="flex flex-col items-start gap-3 [overflow-wrap:anywhere]">
      <div>
        <Heading level={3} className="!text-lg">
          {t("en", `doctor.note.${kind}`)}
        </Heading>
        <Text emphasis="secondary" className="text-sm">
          {t("en", "doctor.inbox.from", { name: doctorName })}
        </Text>
        <Text emphasis="secondary" className="text-sm">
          {moment(createdAt)}
        </Text>
      </div>
      {content?.kind === "note" ? (
        <Text className="whitespace-pre-wrap">{content.text}</Text>
      ) : content ? (
        <dl className="space-y-2">
          {noteRowsOf(content, locale).map(({ label, value }) => (
            <div key={label}>
              <dt className="text-sm text-ink-600">{t("en", label)}</dt>
              <dd className="whitespace-pre-wrap">{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {isAdded && record ? (
        <>
          <Text>{t("en", "doctor.note.isAdded")}</Text>
          <Link href={record} className="inline-flex min-h-11 items-center underline">
            {t("en", "doctor.note.see")}
          </Link>
        </>
      ) : null}
      {isWaiting && canBeSensitive ? (
        <SensitiveSwitch
          on={sensitive}
          suggested={suggested && sensitive}
          onChange={setSensitive}
        />
      ) : null}
      {error ? (
        <Text role="alert" emphasis="error" className="text-sm">
          {error}
        </Text>
      ) : null}
      {isWaiting ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void onAccept()}
          className={SECOND_BUTTON}
        >
          {t("en", isSuggestion ? "doctor.note.add" : "doctor.note.keep")}
        </button>
      ) : null}
      <AskFirst
        open={t("en", isWaiting ? "doctor.note.dismiss" : "doctor.note.remove")}
        title={t("en", isAdded ? "doctor.note.remove.sure" : "doctor.note.dismiss.sure")}
        yes={t("en", isWaiting ? "doctor.note.dismiss" : "doctor.note.remove")}
        no={t("en", "doctor.note.dismiss.no")}
        failed={t("en", "doctor.note.failed")}
        onYes={async () => {
          await api.dismissDoctorNote(id);
          onGone(id);
        }}
      >
        <Text className="text-sm">
          {t("en", isAdded ? "doctor.note.remove.means" : "doctor.note.dismiss.means")}
        </Text>
      </AskFirst>
    </Card>
  );
}
