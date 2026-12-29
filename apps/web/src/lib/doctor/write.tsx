"use client";

import { type CopyKey, t } from "@familia/copy";
import { Allergy, DoctorNoteKind, Encounter } from "@familia/domain";
import { doctorShareProblem, isNotFound } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { type FormEvent, useRef, useState } from "react";

import { apiSignedOut } from "@/lib/api";
import { MAIN_BUTTON } from "@/lib/buttons";
import { emptyForm, type Form, problemOf, toSend } from "@/lib/doctor/write-form";
import { Field, type FieldProblem, findHalfFilled, goToProblem, Labelled } from "@/lib/field";
import { KindField, ReadingFields } from "@/lib/measurements/measurement-form";
import { todayHere } from "@/lib/records/dates";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { whyNotSaved } from "@/lib/why-failed";

type Secret = { token: string; code: string };
type Fields = {
  form: Form;
  set: (some: Partial<Form>) => void;
  problem: FieldProblem | null;
};

/** What a doctor writes back, one thing at a time. It is kept nowhere but here until it is sent. */
export function Write({ token, code, onOver }: Secret & { onOver: () => void }) {
  const [form, setForm] = useState<Form>(() => emptyForm());
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  /** The same for each try of one thing, so that it is saved once. */
  const draftId = useRef<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const fields = useRef<HTMLFormElement>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  const set = (some: Partial<Form>) => {
    setForm((now) => ({ ...now, ...some }));
    // Something else than what may have been saved already.
    draftId.current = null;
    setSaid(null);
  };

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaid(null);
    const found = (fields.current && findHalfFilled(fields.current)) ?? problemOf(form);
    setProblem(found);
    if (found) return goToProblem(found);
    const item = toSend(form);
    if (!item) return setError(t("en", "doctor.write.failed"));
    setBusy(true);
    draftId.current ??= crypto.randomUUID();
    let isSent = false;
    try {
      const { doctorName } = form;
      const notes = { doctorName, items: [item], draftId: draftId.current };
      await apiSignedOut.leaveDoctorNotes(token, code, notes);
      isSent = true;
      draftId.current = null;
      setForm({ ...emptyForm(doctorName), kind: form.kind });
      setSaid(t("en", "doctor.write.sent"));
    } catch (err) {
      const isFull = (await doctorShareProblem(err)) === "too_many_notes";
      if (isFull) setError(t("en", "doctor.write.tooMany"));
      else if (isNotFound(err)) {
        setError(t("en", "doctor.write.gone"));
        onOver();
      } else setError(whyNotSaved(err, t("en", "doctor.write.failed")));
    }
    setBusy(false);
    refocus(isSent ? null : button.current);
  }

  const shared = { form, set, problem };
  return (
    <section aria-labelledby="write">
      <Heading level={2} id="write" className="!text-xl">
        {t("en", "doctor.write.title")}
      </Heading>
      <Text className="mt-1">{t("en", "doctor.write.intro")}</Text>
      <Card className="mt-3">
        <form ref={fields} noValidate onSubmit={(e) => void onSubmit(e)}>
          <fieldset disabled={busy} className="flex min-w-0 flex-col gap-5">
            <Field
              id="doctor-name"
              label={t("en", "doctor.write.name")}
              hint={t("en", "doctor.write.name.hint")}
              autoComplete="off"
              value={form.doctorName}
              onChange={(doctorName) => set({ doctorName })}
              problem={problem}
            />
            <Labelled id="note-kind" label={t("en", "doctor.write.kind")} problem={null}>
              {(box) => (
                <select
                  {...box}
                  value={form.kind}
                  onChange={(e) => {
                    setProblem(null);
                    set({ kind: DoctorNoteKind.parse(e.target.value) });
                  }}
                >
                  {DoctorNoteKind.options.map((kind) => (
                    <option key={kind} value={kind}>
                      {t("en", `doctor.note.${kind}`)}
                    </option>
                  ))}
                </select>
              )}
            </Labelled>
            <KindFields {...shared} />
            {error ? (
              <Text role="alert" emphasis="error" className="text-sm">
                {error}
              </Text>
            ) : null}
            <div>
              <button ref={button} type="submit" className={MAIN_BUTTON}>
                {t("en", busy ? "doctor.write.sending" : "doctor.write.send")}
              </button>
            </div>
          </fieldset>
          <div ref={area}>
            <Said>{said}</Said>
          </div>
        </form>
      </Card>
    </section>
  );
}

const optional = (label: CopyKey) => t("en", "doctor.write.optional", { label: t("en", label) });

function KindFields(all: Fields) {
  const { form, set, problem } = all;
  const text = (
    id: "text" | "name" | "dose" | "frequency" | "reason" | "allergen" | "reaction" | "place",
    label: string,
    more: { rows?: number; hint?: string } = {},
  ) => (
    <Field
      key={id}
      id={id}
      label={label}
      autoComplete="off"
      // eslint-disable-next-line security/detect-object-injection -- one of the names above
      value={form[id]}
      onChange={(value) => set({ [id]: value })}
      problem={problem}
      {...more}
    />
  );
  const notes = (
    <Field
      key="notes"
      id="notes"
      label={t("en", "doctor.write.notes")}
      rows={3}
      value={form.notes}
      onChange={(value) => set({ notes: value })}
      problem={problem}
    />
  );
  switch (form.kind) {
    case "note":
      return text("text", t("en", "doctor.write.text"), { rows: 5 });
    case "condition":
      return (
        <>
          {text("name", t("en", "doctor.write.name.condition"))}
          {notes}
        </>
      );
    case "medication":
      return (
        <>
          {text("name", t("en", "doctor.write.name.medication"))}
          {text("dose", optional("field.dose"), { hint: t("en", "field.dose.hint") })}
          {text("frequency", optional("field.frequency"))}
          {text("reason", optional("doctor.write.reason"))}
          {notes}
        </>
      );
    case "allergy":
      return (
        <>
          {text("allergen", t("en", "doctor.write.allergen"))}
          <Choice {...all} id="allergyType" options={Allergy.shape.allergyType.options} />
          {text("reaction", optional("field.reaction"))}
          <Choice
            {...all}
            id="severity"
            isOptional
            options={["mild", "moderate", "severe", "anaphylaxis"]}
          />
          {notes}
        </>
      );
    case "measurement": {
      const { measured } = form;
      const setMeasured = (some: Partial<Form["measured"]>) =>
        set({ measured: { ...measured, ...some } });
      return (
        <>
          <KindField form={measured} set={setMeasured} isFixed={false} />
          <ReadingFields form={measured} set={setMeasured} problem={problem} />
          <Field
            id="date"
            label={t("en", "doctor.write.date")}
            type="date"
            min="1900-01-01"
            max={todayHere()}
            value={measured.date}
            onChange={(date) => setMeasured({ date })}
            problem={problem}
          />
          <Field
            id="notes"
            label={t("en", "doctor.write.notes")}
            rows={3}
            value={measured.notes}
            onChange={(value) => setMeasured({ notes: value })}
            problem={problem}
          />
        </>
      );
    }
    case "appointment":
      return (
        <>
          <Choice {...all} id="visitType" options={Encounter.shape.type.options} />
          <Field
            id="day"
            label={t("en", "doctor.write.date")}
            type="date"
            min={todayHere()}
            value={form.day}
            onChange={(day) => set({ day })}
            problem={problem}
          />
          <Field
            id="time"
            label={t("en", "doctor.write.time")}
            type="time"
            value={form.time}
            onChange={(time) => set({ time })}
            problem={problem}
          />
          {text("place", optional("doctor.write.place"))}
          {text("reason", optional("doctor.write.visitReason"))}
          {notes}
        </>
      );
  }
}

function Choice({
  form,
  set,
  problem,
  id,
  options,
  isOptional = false,
}: Fields & {
  id: "allergyType" | "severity" | "visitType";
  options: readonly string[];
  isOptional?: boolean;
}) {
  const label = `field.${id}` as const;
  return (
    <Labelled id={id} label={isOptional ? optional(label) : t("en", label)} problem={problem}>
      {(box) => (
        // eslint-disable-next-line security/detect-object-injection -- one of three names
        <select {...box} value={form[id]} onChange={(e) => set({ [id]: e.target.value })}>
          <option value="">{t("en", "doctor.write.choose")}</option>
          {options.map((option) => (
            <option key={option} value={option}>
              {t("en", `${label}.${option}` as CopyKey)}
            </option>
          ))}
        </select>
      )}
    </Labelled>
  );
}
