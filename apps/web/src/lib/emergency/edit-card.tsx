"use client";

import { type CopyKey, t } from "@familia/copy";
import {
  BLOOD_TYPES,
  type BloodType,
  EMERGENCY_TEXT_LIMITS,
  type EmergencyCandidate,
  type EmergencyChoice,
  type EmergencyContact,
  type EmergencyView,
  firstChoice,
  isOnCard,
  isPhoneNumber,
  MOST_EMERGENCY_CONTACTS,
  onlyWithCandidates,
} from "@familia/domain";
import { isChangedSince } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useEffect, useId, useMemo, useState } from "react";
import { flushSync } from "react-dom";

import { api } from "@/lib/api";
import { AskFirst } from "@/lib/ask-first";
import { MAIN_BUTTON, SECOND_BUTTON } from "@/lib/buttons";
import { dateInWords } from "@/lib/details-form";
import { useAllDrafts, useDraft } from "@/lib/drafts";
import { CallNumber } from "@/lib/emergency/call-number";
import { CardView, originOf } from "@/lib/emergency/card-view";
import { deviceCopy, putDeviceCopy } from "@/lib/emergency/device";
import { Field, type FieldProblem, findProblem, goToProblem, Labelled } from "@/lib/field";
import { fullName } from "@/lib/names";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { useSaving } from "@/lib/saving";
import { useSession } from "@/lib/session";
import { whyNotSaved } from "@/lib/why-failed";

import type { EmergencyCard } from "@familia/sdk";

const KINDS = [
  ["allergy", "emergency.card.allergies"],
  ["medication", "emergency.card.medications"],
  ["condition", "emergency.card.conditions"],
] as const;

const NEW_CONTACT: EmergencyContact = { name: "", relation: "", phone: "" };
const fieldOf = (index: number, field: keyof EmergencyContact) => `contact-${index}-${field}`;

/** Such as "Severe" and "paused", where they help to choose. */
function noteOf(candidate: EmergencyCandidate): string {
  const { severity, status } = candidate;
  const notes = [
    severity && severity !== "unknown" ? t("en", `field.severity.${severity}` as CopyKey) : null,
    status === "unknown" ? t("en", "record.statusNotStated") : null,
    status === "paused" || status === "in_remission" ? t("en", `record.status.${status}`) : null,
    originOf(candidate),
  ];
  return notes.filter(Boolean).join(" · ");
}

/** What was said of a record, in place of what was said before. */
const withItem = (choice: EmergencyChoice, { kind, id }: EmergencyCandidate, on: boolean) => ({
  ...choice,
  items: [
    ...choice.items.filter((item) => item.id !== id),
    // Only the sensitive ones are added with a question, and that is the yes.
    ...(on ? [{ kind, id, sensitive: false }] : []),
  ],
});

const DRAFT = "emergency:";

/**
 * True if they had chosen something for an older card. That choice is forgotten: it could put on
 * the card what they took off it elsewhere. One that is being saved is still needed.
 */
function useHadOlderDraft(key: string, busy: boolean): boolean {
  const { typed, drop } = useAllDrafts();
  const [had, setHad] = useState(false);
  const older = [...typed.keys()].find((one) => one.startsWith(DRAFT) && one !== key);
  useEffect(() => {
    if (older === undefined || busy) return;
    setHad(true);
    drop(older);
  }, [older, busy, drop]);
  return had;
}

/**
 * Choosing what is on the card. Then it shows the card as a stranger sees it, and only from
 * there can it be saved.
 */
export function EditCard({ data }: { data: EmergencyCard }) {
  const { user } = useSession();
  const router = useRouter();
  const { choice: stored, savedAt, candidates, bloodType } = data;
  const start = useMemo(
    () => onlyWithCandidates(stored ?? firstChoice(candidates, bloodType), candidates),
    [stored, candidates, bloodType],
  );
  // With when the card was saved: a choice for an older one is never saved over a newer one.
  const key = `${DRAFT}${savedAt ?? "new"}`;
  const [draft, setDraft, forget] = useDraft(key, start);
  // A draft can be older than the records.
  const choice = useMemo(() => onlyWithCandidates(draft, candidates), [draft, candidates]);
  const { busy, begin, end, isHere, tell } = useSaving("emergency");
  const hadOlderDraft = useHadOlderDraft(key, busy);
  const [preview, setPreview] = useState<EmergencyView | null>(null);
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  function set(some: Partial<EmergencyChoice>) {
    setDraft({ ...choice, ...some });
    setProblem(null);
    setError(null);
  }

  const setContact = (index: number, some: Partial<EmergencyContact>) =>
    set({ contacts: choice.contacts.map((one, i) => (i === index ? { ...one, ...some } : one)) });

  const why = async (err: unknown, failed: CopyKey) =>
    (await isChangedSince(err))
      ? t("en", "emergency.edit.changedSince")
      : whyNotSaved(err, t("en", failed));

  async function onPreview(e: FormEvent) {
    e.preventDefault();
    const found = contactProblem(choice.contacts);
    flushSync(() => {
      setProblem(found);
      setError(null);
    });
    if (found) return goToProblem(found);
    const opener = document.activeElement;
    if (!begin()) return;
    try {
      setPreview((await api.previewEmergencyCard(choice)).card);
      window.scrollTo(0, 0);
      refocus();
    } catch (err) {
      setError(await why(err, "emergency.edit.previewFailed"));
      refocus(opener);
    }
    end(false);
  }

  async function onSave() {
    const opener = document.activeElement;
    if (!begin()) return;
    setError(null);
    try {
      const { card } = await api.saveEmergencyCard({ choice, since: savedAt });
      if (deviceCopy()?.owner === user.id) putDeviceCopy({ owner: user.id, card });
    } catch (err) {
      const text = await why(err, "emergency.saveFailed");
      if (isHere()) setError(text);
      else tell({ failed: true, text });
      end(false);
      return refocus(opener);
    }
    forget();
    end(true);
    tell({ text: t("en", "emergency.saved") });
    if (isHere()) router.replace("/me/emergency");
  }

  const failure = error ? (
    <Text role="alert" emphasis="error">
      {error}
    </Text>
  ) : null;

  if (preview) {
    return (
      <div ref={area} className="mt-6 flex flex-col gap-4">
        <div>
          <Heading level={2} data-focus tabIndex={-1} className="outline-none">
            {t("en", "emergency.preview.title")}
          </Heading>
          <Text className="mt-1">{t("en", "emergency.preview.intro")}</Text>
        </div>
        {/* All that the page behind the code has, in the same order (app/e/page.tsx). */}
        <CardView card={preview} />
        <CallNumber country={preview.country} />
        {failure}
        <div className="flex flex-wrap items-end gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => void onSave()}
            className={MAIN_BUTTON}
          >
            {t("en", "emergency.preview.save")}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setPreview(null);
              setError(null);
              refocus();
            }}
            className={SECOND_BUTTON}
          >
            {t("en", "emergency.preview.back")}
          </button>
        </div>
      </div>
    );
  }

  const plain = candidates.filter(({ isSensitive }) => !isSensitive);
  return (
    <div ref={area}>
      <Text data-focus tabIndex={-1} className="mt-2 outline-none">
        {t("en", "emergency.edit.intro")}
      </Text>
      <Said>{hadOlderDraft ? t("en", "phone.changedElsewhere") : null}</Said>
      <Text className="mt-2">{t("en", "emergency.edit.country")}</Text>
      {/* noValidate: the browser would say what is missing in its own words. */}
      <form noValidate onSubmit={(e) => void onPreview(e)} className="mt-6">
        <fieldset disabled={busy} className="flex min-w-0 flex-col gap-4">
          <Part title="emergency.edit.about">
            <Box
              name={t("en", "emergency.edit.name")}
              note={fullName(user)}
              checked={choice.showName}
              onChange={(showName) => set({ showName })}
            />
            <Box
              name={t("en", "emergency.edit.birthDate")}
              note={user.dateOfBirth ? dateInWords(user.dateOfBirth.slice(0, 10)) : ""}
              checked={choice.showBirthDate}
              onChange={(showBirthDate) => set({ showBirthDate })}
            />
            <div className="mt-2">
              <Labelled
                id="blood-type"
                label={t("en", "emergency.edit.bloodType")}
                hint={t("en", "emergency.edit.bloodType.hint")}
                problem={null}
              >
                {(shared) => (
                  <select
                    {...shared}
                    value={choice.bloodType ?? ""}
                    onChange={(e) =>
                      set({ bloodType: (e.target.value || null) as BloodType | null })
                    }
                  >
                    <option value="">{t("en", "emergency.edit.bloodType.none")}</option>
                    {BLOOD_TYPES.map((type) => (
                      <option key={type}>{type}</option>
                    ))}
                  </select>
                )}
              </Labelled>
            </div>
          </Part>

          {KINDS.map(([kind, title]) => {
            const records = plain.filter((one) => one.kind === kind);
            return (
              <Part key={kind} title={title}>
                {records.length === 0 ? (
                  <Text emphasis="secondary">{t("en", "emergency.edit.noRecords")}</Text>
                ) : null}
                {records.map((one) => (
                  <Box
                    key={one.id}
                    name={one.name}
                    note={noteOf(one)}
                    checked={isOnCard(choice, one)}
                    onChange={(on) => set(withItem(choice, one, on))}
                  />
                ))}
              </Part>
            );
          })}

          <SensitiveRecords
            records={candidates.filter(({ isSensitive }) => isSensitive)}
            choice={choice}
            onChange={set}
          />

          <Part title="emergency.edit.contacts">
            <Text emphasis="secondary" className="text-sm">
              {t("en", "emergency.edit.contacts.about")}
            </Text>
            {choice.contacts.map((contact, i) => (
              <Contact
                key={i}
                index={i}
                contact={contact}
                problem={problem}
                onChange={(some) => setContact(i, some)}
                onRemove={() => {
                  set({ contacts: choice.contacts.filter((_, other) => other !== i) });
                  requestAnimationFrame(() => document.getElementById("add-contact")?.focus());
                }}
              />
            ))}
            <button
              type="button"
              id="add-contact"
              disabled={choice.contacts.length >= MOST_EMERGENCY_CONTACTS}
              onClick={() => {
                const index = choice.contacts.length;
                flushSync(() => set({ contacts: [...choice.contacts, NEW_CONTACT] }));
                document.getElementById(fieldOf(index, "name"))?.focus();
              }}
              className={`mt-3 ${SECOND_BUTTON}`}
            >
              {t("en", "emergency.edit.contact.add")}
            </button>
          </Part>
        </fieldset>
        <button type="submit" disabled={busy} className={`!mt-6 ${MAIN_BUTTON}`}>
          {t("en", "emergency.edit.preview")}
        </button>
        <div className="mt-3">{failure}</div>
      </form>
    </div>
  );
}

function contactProblem(contacts: EmergencyContact[]): FieldProblem | null {
  for (const [i, { name, relation, phone }] of contacts.entries()) {
    const { contactName, relation: relationLimit, phone: phoneLimit } = EMERGENCY_TEXT_LIMITS;
    const label = (key: CopyKey) => t("en", key);
    const found = findProblem([
      {
        ...{ id: fieldOf(i, "name"), value: name, limit: contactName, isName: true },
        label: label("emergency.edit.contact.name"),
        needed: label("emergency.edit.contact.noName"),
      },
      {
        ...{ id: fieldOf(i, "relation"), value: relation, limit: relationLimit, isName: true },
        label: label("emergency.edit.contact.relation"),
      },
      {
        ...{ id: fieldOf(i, "phone"), value: phone, limit: phoneLimit },
        label: label("emergency.edit.contact.phone"),
        needed: label("emergency.edit.contact.noPhone"),
      },
    ]);
    if (found) return found;
    if (!isPhoneNumber(phone)) {
      return { id: fieldOf(i, "phone"), message: label("emergency.edit.contact.noPhone") };
    }
  }
  return null;
}

function Part({ title, children }: { title: CopyKey; children: ReactNode }) {
  const id = useId();
  return (
    <Card role="group" aria-labelledby={id}>
      <Heading level={2} id={id} className="mb-1 !text-xl">
        {t("en", title)}
      </Heading>
      {children}
    </Card>
  );
}

function Box({
  name,
  note,
  checked,
  onChange,
}: {
  name: string;
  note: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="flex min-h-11 items-center gap-3 py-1">
      <input
        type="checkbox"
        className="h-5 w-5 shrink-0"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="min-w-0 [overflow-wrap:anywhere]">
        {name}
        {note ? <span className="block text-sm text-ink-600">{note}</span> : null}
      </span>
    </label>
  );
}

/**
 * Sensitive records, by name only once the person opens the list. Each one is added by itself,
 * after a question.
 */
function SensitiveRecords({
  records,
  choice,
  onChange,
}: {
  records: EmergencyCandidate[];
  choice: EmergencyChoice;
  onChange: (some: Partial<EmergencyChoice>) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const id = useId();
  if (records.length === 0) return null;
  return (
    <Part title="emergency.edit.sensitive">
      <Text emphasis="secondary" className="text-sm">
        {t("en", "emergency.edit.sensitive.about")}
      </Text>
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={isOpen ? id : undefined}
        onClick={() => setIsOpen(!isOpen)}
        className={`mt-3 ${SECOND_BUTTON}`}
      >
        {t("en", isOpen ? "emergency.edit.sensitive.hide" : "emergency.edit.sensitive.show")}
      </button>
      {isOpen ? (
        <ul id={id} className="mt-3 divide-y divide-ink-200">
          {records.map((one) => (
            <li key={one.id} className="flex flex-col items-start gap-2 py-3">
              <span className="max-w-full [overflow-wrap:anywhere]">
                {t("en", `packet.item.${one.kind}` as CopyKey)}: <strong>{one.name}</strong>
                {originOf(one) ? <span className="block text-sm">{originOf(one)}</span> : null}
                {isOnCard(choice, one) ? (
                  <span className="block text-sm">{t("en", "emergency.edit.sensitive.isOn")}</span>
                ) : null}
              </span>
              {isOnCard(choice, one) ? (
                <button
                  type="button"
                  aria-label={t("en", "emergency.edit.sensitive.removeOne", { name: one.name })}
                  onClick={() => onChange(withItem(choice, one, false))}
                  className={SECOND_BUTTON}
                >
                  {t("en", "emergency.edit.sensitive.remove")}
                </button>
              ) : (
                <AskFirst
                  open={t("en", "emergency.edit.sensitive.add")}
                  label={t("en", "emergency.edit.sensitive.addOne", { name: one.name })}
                  title={t("en", "emergency.edit.sensitive.sure")}
                  yes={t("en", "emergency.edit.sensitive.add")}
                  no={t("en", "emergency.edit.sensitive.leaveOut")}
                  failed={t("en", "emergency.code.failed")}
                  onYes={async () => {
                    const { items } = withItem(choice, one, false);
                    const { kind, id } = one;
                    onChange({ items: [...items, { kind, id, sensitive: true }] });
                  }}
                >
                  <Text className="text-sm">{t("en", "emergency.edit.sensitive.means")}</Text>
                </AskFirst>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </Part>
  );
}

function Contact({
  index,
  contact: { name, relation, phone },
  problem,
  onChange,
  onRemove,
}: {
  index: number;
  contact: EmergencyContact;
  problem: FieldProblem | null;
  onChange: (some: Partial<EmergencyContact>) => void;
  onRemove: () => void;
}) {
  const id = useId();
  const number = index + 1;
  return (
    <div
      role="group"
      aria-labelledby={id}
      className="mt-4 flex flex-col gap-3 border-t border-ink-200 pt-4"
    >
      <Heading level={3} id={id} className="!text-base">
        {t("en", "emergency.edit.contact", { number })}
      </Heading>
      <Field
        id={fieldOf(index, "name")}
        label={t("en", "emergency.edit.contact.name")}
        autoComplete="off"
        value={name}
        onChange={(name) => onChange({ name })}
        problem={problem}
      />
      <Field
        id={fieldOf(index, "relation")}
        label={t("en", "emergency.edit.contact.relation")}
        autoComplete="off"
        value={relation}
        onChange={(relation) => onChange({ relation })}
        problem={problem}
      />
      <Field
        id={fieldOf(index, "phone")}
        label={t("en", "emergency.edit.contact.phone")}
        hint={t("en", "emergency.edit.contact.phoneHint")}
        type="tel"
        autoComplete="off"
        value={phone}
        onChange={(phone) => onChange({ phone })}
        problem={problem}
      />
      <button type="button" onClick={onRemove} className={`self-start ${SECOND_BUTTON}`}>
        {t("en", "emergency.edit.contact.remove", { number })}
      </button>
    </div>
  );
}
