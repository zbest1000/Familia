// What a doctor writes, as the form has it: what stands in it, what is wrong, what is sent.

import { t } from "@familia/copy";
import {
  type Allergy,
  type DoctorNoteInput,
  type DoctorNoteKind,
  type Encounter,
  TEXT_LIMITS,
} from "@familia/domain";

import { type FieldProblem, findProblem } from "@/lib/field";
import * as measurement from "@/lib/measurements/form";
import { partsOfTime, toVisitTime } from "@/lib/records/dates";

export type Form = {
  doctorName: string;
  kind: DoctorNoteKind;
  text: string;
  /** Of a condition or a medication. */
  name: string;
  dose: string;
  frequency: string;
  reason: string;
  allergen: string;
  allergyType: Allergy["allergyType"] | "";
  reaction: string;
  severity: NonNullable<Allergy["severity"]> | "";
  visitType: Encounter["type"] | "";
  /** "2027-03-04", and "09:30" or empty. */
  day: string;
  time: string;
  place: string;
  /** For all but a note and a measurement, which has its own. */
  notes: string;
  measured: measurement.Form;
};

export const emptyForm = (doctorName = ""): Form => ({
  ...{ doctorName, kind: "note", text: "", name: "", dose: "", frequency: "", reason: "" },
  ...{ allergen: "", allergyType: "", reaction: "", severity: "", visitType: "" },
  ...{ day: "", time: "", place: "", notes: "", measured: measurement.emptyForm("kg") },
});

type Checked = Parameters<typeof findProblem>[0][number];

const nameOf = (form: Form): Checked => ({
  ...{ id: "doctor-name", label: t("en", "doctor.write.name"), value: form.doctorName },
  ...{ limit: TEXT_LIMITS.personName, needed: t("en", "doctor.write.name.needed"), isName: true },
});
const notesOf = (form: Form): Checked => ({
  ...{ id: "notes", label: t("en", "field.notes"), value: form.notes },
  limit: TEXT_LIMITS.recordNote,
});

/** The first field that the API would refuse. */
export function problemOf(form: Form): FieldProblem | null {
  const wrongName = findProblem([nameOf(form)]);
  if (wrongName) return wrongName;
  const choice = (id: "allergyType" | "visitType") =>
    // eslint-disable-next-line security/detect-object-injection -- one of two names
    form[id] ? null : { id, message: t("en", `field.${id}.needed`) };
  const text = (id: keyof Form, label: string, limit: number, needed?: string): Checked => ({
    // eslint-disable-next-line security/detect-object-injection -- a name of the form's own
    ...{ id, label, value: String(form[id]), limit },
    ...(needed && { needed }),
  });
  const needsName = t("en", "field.name.needed");
  switch (form.kind) {
    case "note":
      return findProblem([
        text(
          "text",
          t("en", "doctor.write.text"),
          TEXT_LIMITS.recordNote,
          t("en", "doctor.write.text.needed"),
        ),
      ]);
    case "condition":
      return findProblem([
        text("name", t("en", "doctor.write.name.condition"), TEXT_LIMITS.conditionName, needsName),
        notesOf(form),
      ]);
    case "medication":
      return findProblem([
        text(
          "name",
          t("en", "doctor.write.name.medication"),
          TEXT_LIMITS.medicationName,
          needsName,
        ),
        text("dose", t("en", "field.dose"), TEXT_LIMITS.dose),
        text("frequency", t("en", "field.frequency"), TEXT_LIMITS.frequency),
        text("reason", t("en", "doctor.write.reason"), TEXT_LIMITS.medicationReason),
        notesOf(form),
      ]);
    case "allergy":
      return (
        findProblem([
          text(
            "allergen",
            t("en", "doctor.write.allergen"),
            TEXT_LIMITS.allergen,
            t("en", "doctor.write.allergen.needed"),
          ),
        ]) ??
        choice("allergyType") ??
        findProblem([
          text("reaction", t("en", "field.reaction"), TEXT_LIMITS.reaction),
          notesOf(form),
        ])
      );
    case "measurement":
      return measurement.problemOf(form.measured);
    case "appointment":
      return (
        choice("visitType") ??
        (form.day ? null : { id: "day", message: t("en", "doctor.write.date.needed") }) ??
        findProblem([
          text("place", t("en", "doctor.write.place"), TEXT_LIMITS.visitFacility),
          text("reason", t("en", "doctor.write.visitReason"), TEXT_LIMITS.visitReason),
          notesOf(form),
        ])
      );
  }
}

/** For a form in which `problemOf` found nothing. Null if it is not whole. */
export function toSend(form: Form): DoctorNoteInput | null {
  const { kind, name, notes, reason } = form;
  switch (kind) {
    case "note":
      return { kind, text: form.text };
    case "condition":
      return { kind, name, notes };
    case "medication": {
      const [doseText, frequencyText] = [form.dose, form.frequency];
      return { kind, name, doseText, frequencyText, reason, notes };
    }
    case "allergy": {
      const { allergen, allergyType, reaction, severity } = form;
      if (!allergyType) return null;
      return { kind, allergen, allergyType, reaction, severity: severity || null, notes };
    }
    case "measurement":
      return { kind, ...measurement.toSend(form.measured) };
    case "appointment": {
      const { visitType, day, time, place: facilityName } = form;
      // Where this browser is, as the visit is most likely there.
      const precision = time ? "time" : "day";
      const typed = partsOfTime({ time: `${day}T${time || "00:00"}`, precision });
      const start = toVisitTime(typed, null);
      if (!visitType || !start) return null;
      return {
        ...{ kind, visitType, facilityName, reason, notes },
        ...{ startTime: start.time, startTimePrecision: start.precision },
      };
    }
  }
}
