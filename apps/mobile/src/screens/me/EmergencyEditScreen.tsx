import { t, type CopyKey } from "@familia/copy";
import {
  BLOOD_TYPES,
  canBeSeen,
  EMERGENCY_TEXT_LIMITS,
  firstChoice,
  isOnCard,
  isPhoneNumber,
  MOST_EMERGENCY_CONTACTS,
  onlyWithCandidates,
  type EmergencyCandidate,
  type EmergencyChoice,
  type EmergencyContact,
  type EmergencyView,
} from "@familia/domain";
import { isChangedSince } from "@familia/sdk";
import { Card, Text } from "@familia/ui-mobile";
import { useEffect, useMemo, useState } from "react";
import { AccessibilityInfo, View } from "react-native";

import { api } from "../../lib/api";
import { useDrafts } from "../../lib/drafts";
import { useDates } from "../../lib/me/dates";
import { whyWrongText } from "../../lib/me/fields";
import { followCard } from "../../lib/me/follow-card";
import { useMe } from "../../lib/signed-in";
import { useForm } from "../../lib/use-form";
import { useLoad } from "../../lib/use-load";
import { whyFailed } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import {
  Button,
  Heading,
  ManyChoices,
  OneChoice,
  Problem,
  SaveButton,
  Screen,
  TextField,
  useBack,
  WhenLoaded,
} from "../../ui";

import { CallNumber } from "./CallNumber";
import { CardView, originOf, severityOf } from "./CardView";
import { ToCheck } from "./EmergencyScreen";
import { Part, Said, styles } from "./parts";

import type { EmergencyCard } from "@familia/sdk";

const KINDS = [
  ["allergy", "emergency.card.allergies"],
  ["medication", "emergency.card.medications"],
  ["condition", "emergency.card.conditions"],
] as const;

const NEW_CONTACT: EmergencyContact = { name: "", relation: "", phone: "" };

export function EmergencyEditScreen() {
  const loaded = useLoad(() => api.emergencyCard(), t("en", "emergency.loadFailed"));
  return (
    <Screen intro={t("en", "emergency.edit.intro")}>
      <WhenLoaded of={loaded}>
        {(data) => (
          // From the start again if something else is saved now, also without what was typed.
          <EditCard key={data.savedAt ?? "new"} data={data} reload={loaded.reload} />
        )}
      </WhenLoaded>
    </Screen>
  );
}

/** Such as "Penicillin, Severe, paused", where it helps to choose. */
function labelOf(candidate: EmergencyCandidate): string {
  const { name, severity, status } = candidate;
  const status_ =
    status === "unknown"
      ? t("en", "record.statusNotStated")
      : status === "paused" || status === "in_remission"
        ? t("en", `record.status.${status}`)
        : null;
  return [name, severityOf(severity), status_, originOf(candidate)].filter(Boolean).join(" · ");
}

/** What was said of a record, in place of what was said before. */
const withItem = (
  choice: EmergencyChoice,
  { kind, id }: EmergencyCandidate,
  { on, sensitive }: { on: boolean; sensitive: boolean },
) => [...choice.items.filter((item) => item.id !== id), ...(on ? [{ kind, id, sensitive }] : [])];

function contactProblem(contacts: EmergencyContact[]): string | null {
  for (const [index, { name, relation, phone }] of contacts.entries()) {
    const who = t("en", "emergency.edit.contact", { number: index + 1 });
    const problem = !canBeSeen(name)
      ? t("en", "emergency.edit.contact.noName")
      : (whyWrongText(
          t("en", "emergency.edit.contact.name"),
          name,
          EMERGENCY_TEXT_LIMITS.contactName,
        ) ??
        whyWrongText(
          t("en", "emergency.edit.contact.relation"),
          relation,
          EMERGENCY_TEXT_LIMITS.relation,
        ) ??
        (isPhoneNumber(phone) ? null : t("en", "emergency.edit.contact.noPhone")) ??
        whyWrongText(t("en", "emergency.edit.contact.phone"), phone, EMERGENCY_TEXT_LIMITS.phone));
    if (problem) return `${who}. ${problem}`;
  }
  return null;
}

const DRAFT = "emergency:";

/**
 * True if they had chosen something for an older card. That choice is forgotten: it could put on
 * the card what they took off it elsewhere.
 */
function useHadOlderDraft(name: string): boolean {
  const { all, forget } = useDrafts();
  const [had, setHad] = useState(false);
  // One that is being saved is still needed for its answer.
  const older = [...all].find(
    ([key, { values, busy }]) => key.startsWith(DRAFT) && key !== name && values && !busy,
  )?.[0];
  useEffect(() => {
    if (older === undefined) return;
    setHad(true);
    forget(older);
  }, [older, forget]);
  return had;
}

/**
 * Choosing what is on the card. Then it shows the card as a stranger sees it, and only from
 * there can it be saved.
 */
function EditCard({ data, reload }: { data: EmergencyCard; reload: () => Promise<void> }) {
  const me = useMe();
  const go = useGo();
  const dates = useDates();
  const { choice: stored, savedAt, candidates, bloodType } = data;
  const start = useMemo(
    () => onlyWithCandidates(stored ?? firstChoice(candidates, bloodType), candidates),
    [stored, candidates, bloodType],
  );
  const [preview, setPreview] = useState<EmergencyView | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [previewProblem, setPreviewProblem] = useState<string | null>(null);
  const [isOutdated, setIsOutdated] = useState(false);

  // With when the card was saved: a choice for an older one is never saved over a newer one.
  const name = `${DRAFT}${savedAt ?? "new"}`;
  const hadOlderDraft = useHadOlderDraft(name);
  const form = useForm<EmergencyChoice>({
    name,
    start,
    save: async (values) => {
      const choice = onlyWithCandidates(values, candidates);
      const { card } = await api.saveEmergencyCard({ choice, since: savedAt });
      // The copy on this phone, if there is one. The card itself is saved in any case.
      await followCard(me.id, card);
    },
    explain: async (err) =>
      (await isChangedSince(err))
        ? changedSince()
        : whyFailed(err, t("en", "emergency.saveFailed")),
    onSaved: () => {
      AccessibilityInfo.announceForAccessibility(t("en", "emergency.saved"));
      go.back();
    },
  });
  // A draft can be older than the records.
  const choice = useMemo(
    () => onlyWithCandidates(form.values, candidates),
    [form.values, candidates],
  );

  function changedSince(): string {
    setIsOutdated(true);
    return t("en", "emergency.edit.changedSince");
  }

  // Back from the preview goes to the choices, not away from the card.
  useBack(() => {
    if (!preview || form.busy) return preview !== null;
    setPreview(null);
    return true;
  });

  function set(some: Partial<EmergencyChoice>) {
    setPreviewProblem(null);
    form.set(some);
  }
  const setContact = (index: number, some: Partial<EmergencyContact>) =>
    set({ contacts: choice.contacts.map((one, i) => (i === index ? { ...one, ...some } : one)) });

  async function onPreview() {
    const wrong = contactProblem(choice.contacts);
    setPreviewProblem(wrong);
    if (wrong) return AccessibilityInfo.announceForAccessibility(wrong);
    setIsLoading(true);
    try {
      setPreview((await api.previewEmergencyCard(choice)).card);
      AccessibilityInfo.announceForAccessibility(t("en", "emergency.preview.title"));
    } catch (err) {
      const why = (await isChangedSince(err))
        ? changedSince()
        : whyFailed(err, t("en", "emergency.edit.previewFailed"));
      setPreviewProblem(why);
      AccessibilityInfo.announceForAccessibility(why);
    }
    setIsLoading(false);
  }

  async function onStartAgain() {
    form.discard();
    await reload();
    setPreview(null);
    setPreviewProblem(null);
    setIsOutdated(false);
  }
  const startAgain = isOutdated ? (
    <Button
      look="second"
      label={t("en", "phone.startAgain")}
      disabled={form.busy}
      onPress={() => void onStartAgain()}
    />
  ) : null;

  if (preview) {
    return (
      <>
        <Heading>{t("en", "emergency.preview.title")}</Heading>
        <Text>{t("en", "emergency.preview.intro")}</Text>
        {/* All that the page behind the code has, in the same order. */}
        <CardView card={preview} />
        <CallNumber country={preview.country} />
        {isOutdated ? (
          <Problem text={form.problem} />
        ) : (
          <SaveButton form={form} label={t("en", "emergency.preview.save")} />
        )}
        {startAgain}
        <Button
          look="second"
          label={t("en", "emergency.preview.back")}
          disabled={form.busy}
          onPress={() => setPreview(null)}
        />
      </>
    );
  }

  const open = candidates.filter((one) => !one.isSensitive);
  const sensitive = candidates.filter((one) => one.isSensitive);
  const fullName = [me.firstName, me.lastName].filter(Boolean).join(" ");
  return (
    <>
      <Said text={hadOlderDraft ? t("en", "phone.changedElsewhere") : null} />
      <ToCheck {...data.toCheck} />
      <Part title={t("en", "emergency.edit.about")}>
        <ManyChoices
          label={t("en", "emergency.edit.about")}
          hidesLabel
          hint={t("en", "emergency.edit.country")}
          choices={[
            { value: "name", label: `${t("en", "emergency.edit.name")}: ${fullName}` },
            ...(me.dateOfBirth
              ? [
                  {
                    value: "birthDate",
                    label: `${t("en", "emergency.edit.birthDate")}: ${dates.date(me.dateOfBirth)}`,
                  },
                ]
              : []),
          ]}
          values={[
            ...(choice.showName ? ["name"] : []),
            ...(choice.showBirthDate && me.dateOfBirth ? ["birthDate"] : []),
          ]}
          onChange={(on) =>
            set({ showName: on.includes("name"), showBirthDate: on.includes("birthDate") })
          }
        />
        <OneChoice
          label={t("en", "emergency.edit.bloodType")}
          hint={t("en", "emergency.edit.bloodType.hint")}
          choices={[
            { value: "", label: t("en", "emergency.edit.bloodType.none") },
            ...BLOOD_TYPES.map((value) => ({ value: value as string, label: value })),
          ]}
          value={choice.bloodType ?? ""}
          needed
          onChange={(value) => set({ bloodType: BLOOD_TYPES.find((one) => one === value) ?? null })}
        />
      </Part>
      {KINDS.map(([kind, title]) => {
        const all = open.filter((one) => one.kind === kind);
        return (
          <Part key={kind} title={t("en", title)}>
            {all.length === 0 ? (
              <Text emphasis="secondary">{t("en", "emergency.edit.noRecords")}</Text>
            ) : (
              <ManyChoices
                label={t("en", title)}
                hidesLabel
                choices={all.map((one) => ({ value: one.id, label: labelOf(one) }))}
                values={all.filter((one) => isOnCard(choice, one)).map(({ id }) => id)}
                onChange={(on) =>
                  set({
                    items: all.reduce(
                      (items, one) =>
                        withItem({ ...choice, items }, one, {
                          on: on.includes(one.id),
                          sensitive: false,
                        }),
                      choice.items,
                    ),
                  })
                }
              />
            )}
          </Part>
        );
      })}
      {sensitive.length > 0 ? (
        <Sensitive
          candidates={sensitive}
          choice={choice}
          onChange={(one, on) => set({ items: withItem(choice, one, { on, sensitive: true }) })}
        />
      ) : null}
      <Part title={t("en", "emergency.edit.contacts")}>
        <Text>{t("en", "emergency.edit.contacts.about")}</Text>
        {choice.contacts.map((contact, index) => {
          const who = t("en", "emergency.edit.contact", { number: index + 1 });
          const label = (key: CopyKey) => `${who}: ${t("en", key)}`;
          return (
            <View key={index} style={styles.apart}>
              <TextField
                label={label("emergency.edit.contact.name")}
                value={contact.name}
                onChange={(name) => setContact(index, { name })}
                autoComplete="off"
              />
              <TextField
                label={label("emergency.edit.contact.relation")}
                value={contact.relation}
                onChange={(relation) => setContact(index, { relation })}
              />
              <TextField
                label={label("emergency.edit.contact.phone")}
                hint={t("en", "emergency.edit.contact.phoneHint")}
                value={contact.phone}
                onChange={(phone) => setContact(index, { phone })}
                keyboardType="phone-pad"
                autoComplete="off"
              />
              <Button
                look="quiet"
                label={t("en", "emergency.edit.contact.remove", { number: index + 1 })}
                onPress={() => set({ contacts: choice.contacts.filter((_, i) => i !== index) })}
              />
            </View>
          );
        })}
        {choice.contacts.length < MOST_EMERGENCY_CONTACTS ? (
          <Button
            look="second"
            label={t("en", "emergency.edit.contact.add")}
            onPress={() => set({ contacts: [...choice.contacts, NEW_CONTACT] })}
          />
        ) : null}
      </Part>
      <Problem text={previewProblem} />
      {startAgain}
      <Button
        label={t("en", "emergency.edit.preview")}
        busy={isLoading}
        disabled={isOutdated}
        onPress={() => void onPreview()}
      />
    </>
  );
}

/** Someone beside them may see the screen, so they open the list, and answer for each one. */
function Sensitive({
  candidates,
  choice,
  onChange,
}: {
  candidates: EmergencyCandidate[];
  choice: EmergencyChoice;
  onChange: (one: EmergencyCandidate, on: boolean) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [asked, setAsked] = useState<string | null>(null);
  return (
    <Part title={t("en", "emergency.edit.sensitive")}>
      <Text>{t("en", "emergency.edit.sensitive.about")}</Text>
      <Button
        look="second"
        label={t("en", isOpen ? "emergency.edit.sensitive.hide" : "emergency.edit.sensitive.show")}
        onPress={() => {
          setIsOpen(!isOpen);
          setAsked(null);
        }}
      />
      {(isOpen ? candidates : []).map((one) => (
        <Card key={one.id} style={styles.gap}>
          <Text style={styles.strong}>{labelOf(one)}</Text>
          {isOnCard(choice, one) ? (
            <>
              <Text>{t("en", "emergency.edit.sensitive.isOn")}</Text>
              <Button
                look="second"
                label={t("en", "emergency.edit.sensitive.remove")}
                accessibilityLabel={t("en", "emergency.edit.sensitive.removeOne", {
                  name: one.name,
                })}
                onPress={() => onChange(one, false)}
              />
            </>
          ) : asked === one.id ? (
            <>
              <Text style={styles.strong}>{t("en", "emergency.edit.sensitive.sure")}</Text>
              <Text>{t("en", "emergency.edit.sensitive.means")}</Text>
              <View style={styles.buttons}>
                <Button
                  label={t("en", "emergency.edit.sensitive.add")}
                  onPress={() => {
                    setAsked(null);
                    onChange(one, true);
                  }}
                />
                <Button
                  look="second"
                  label={t("en", "emergency.edit.sensitive.leaveOut")}
                  onPress={() => setAsked(null)}
                />
              </View>
            </>
          ) : (
            <Button
              look="second"
              label={t("en", "emergency.edit.sensitive.add")}
              accessibilityLabel={t("en", "emergency.edit.sensitive.addOne", { name: one.name })}
              onPress={() => setAsked(one.id)}
            />
          )}
        </Card>
      ))}
    </Part>
  );
}
