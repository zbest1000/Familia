import { t, type CopyKey } from "@familia/copy";
import {
  addedSince,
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
import { isChangedSince, mayHaveWorked } from "@familia/sdk";
import { space } from "@familia/tokens";
import { useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, StyleSheet, View, type Text as RNText } from "react-native";

import { api } from "../../lib/api";
import { useDrafts } from "../../lib/drafts";
import { originOf, severityOf } from "../../lib/me/card-words";
import { useDates } from "../../lib/me/dates";
import { whyWrongText } from "../../lib/me/fields";
import { followCard } from "../../lib/me/follow-card";
import { inOneLine, keepNumber } from "../../lib/one-line";
import { sayNext } from "../../lib/say-next";
import { useMe } from "../../lib/signed-in";
import { useForm } from "../../lib/use-form";
import { useLoad, type Loaded } from "../../lib/use-load";
import { whyFailed } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import { useShown } from "../../records/use-shown";
import {
  Button,
  Buttons,
  Card,
  Fold,
  Foot,
  Heading,
  IntoView,
  ManyChoices,
  Note,
  OneChoice,
  Part,
  plainLabel,
  Problem,
  readFrom,
  Row,
  Rows,
  Said,
  SaveFoot,
  SaysInFoot,
  Screen,
  Text,
  TextField,
  useBack,
  useKeyboard,
  useLargeText,
  usePage,
  WhenLoaded,
  whichField,
  Whole,
} from "../../ui";

import { NumberInWords } from "./CallNumber";
import { CardView } from "./CardView";
import { ToCheck } from "./EmergencyScreen";

import type { EmergencyCard } from "@familia/sdk";

const KINDS = [
  ["allergy", "emergency.card.allergies"],
  ["medication", "emergency.card.medications"],
  ["condition", "emergency.card.conditions"],
] as const;

const NEW_CONTACT: EmergencyContact = { name: "", relation: "", phone: "" };

type Kind = EmergencyCandidate["kind"];

/** `added`: the kinds that have something new for the card. Then the page begins at the records. */
type Opened = { route?: { params?: { added?: Kind[] } | undefined } };

export function EmergencyEditScreen({ route }: Opened) {
  const loaded = useLoad(() => api.emergencyCard(), t("en", "emergency.loadFailed"));
  const { data } = loaded;
  if (!data) {
    return (
      <Screen head="compact" intro={t("en", "emergency.edit.intro")}>
        <WhenLoaded of={loaded}>{() => null}</WhenLoaded>
      </Screen>
    );
  }
  // From the start again if something else is saved now, also without what was typed.
  return (
    <EditCard
      key={data.savedAt ?? "new"}
      data={data}
      loaded={loaded}
      added={route?.params?.added}
    />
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
  return inOneLine([name, severityOf(severity), status_, originOf(candidate)]);
}

/** What was said of a record, in place of what was said before. */
const withItem = (
  choice: EmergencyChoice,
  { kind, id }: EmergencyCandidate,
  { on, sensitive }: { on: boolean; sensitive: boolean },
) => [...choice.items.filter((item) => item.id !== id), ...(on ? [{ kind, id, sensitive }] : [])];

/** `field`: what it is called, such as "Person 2, Name". `words`: that, and what is wrong with it. */
type Wrong = { name: string; field: string; problem: string; words: string };

const nameOf = (index: number, part: keyof EmergencyContact) => `contact.${index}.${part}`;

const LABELS = {
  name: "emergency.edit.contact.name",
  relation: "emergency.edit.contact.relation",
  phone: "emergency.edit.contact.phone",
} as const satisfies Record<keyof EmergencyContact, CopyKey>;

/** Such as "Person 2, Name": several people have the same fields. */
const ofPerson = (index: number, field: string) =>
  t("en", "phone.help.contactField", {
    person: t("en", "emergency.edit.contact", { number: index + 1 }),
    field,
  });

/** The first thing about the people to call that the API would refuse, and in which field. */
function wrongContact(contacts: EmergencyContact[]): Wrong | null {
  for (const [index, { name, relation, phone }] of contacts.entries()) {
    const limits = EMERGENCY_TEXT_LIMITS;
    const problems = {
      name: canBeSeen(name)
        ? whyWrongText(t("en", LABELS.name), name, limits.contactName)
        : t("en", "emergency.edit.contact.noName"),
      relation: whyWrongText(t("en", LABELS.relation), relation, limits.relation),
      phone: isPhoneNumber(phone)
        ? whyWrongText(t("en", LABELS.phone), phone, limits.phone)
        : phone.trim() === ""
          ? t("en", "phone.help.contactPhone.none")
          : keepNumber(t("en", "phone.help.contactPhone.wrong")),
    };
    for (const part of ["name", "relation", "phone"] as const) {
      // eslint-disable-next-line security/detect-object-injection -- one of three names
      const [problem, label] = [problems[part], LABELS[part]];
      if (!problem) continue;
      const field = ofPerson(index, plainLabel(t("en", label)));
      return {
        name: nameOf(index, part),
        field,
        problem,
        words: whichField(field, problem),
      };
    }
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
function EditCard({
  data,
  loaded,
  added,
}: {
  data: EmergencyCard;
  loaded: Loaded<EmergencyCard>;
  added: Kind[] | undefined;
}) {
  const me = useMe();
  const go = useGo();
  const { choice: stored, savedAt, candidates, bloodType } = data;
  const start = useMemo(
    () => onlyWithCandidates(stored ?? firstChoice(candidates, bloodType), candidates),
    [stored, candidates, bloodType],
  );
  const [preview, setPreview] = useState<EmergencyView | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [previewProblem, setPreviewProblem] = useState<string | null>(null);
  const [wrong, setWrong] = useState<Wrong | null>(null);
  /** What changed elsewhere, in words. Then nothing can be saved until it is loaded again. */
  const [outdated, setOutdated] = useState<string | null>(null);
  /** The page asks something. Until they answer, its foot is away: it looks like the answer. */
  const [isAsking, setIsAsking] = useState(false);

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
    explain: async (err) => {
      if (await isChangedSince(err)) return changedSince();
      // Then nobody knows whether it was saved, and the form says so itself.
      return mayHaveWorked(err) ? null : whyFailed(err, t("en", "emergency.saveFailed"));
    },
    onSaved: () => {
      sayNext(t("en", "emergency.saved"));
      go.back();
    },
  });
  // A draft can be older than the records.
  const choice = useMemo(
    () => onlyWithCandidates(form.values, candidates),
    [form.values, candidates],
  );

  function changedSince(): string {
    const words = t("en", "emergency.edit.changedSince");
    setOutdated(words);
    return words;
  }

  // Back from the preview goes to the choices, not away from the card.
  useBack(() => {
    if (!preview || form.busy) return preview !== null;
    setPreview(null);
    return true;
  }, preview !== null);

  function set(some: Partial<EmergencyChoice>) {
    setPreviewProblem(null);
    setWrong(null);
    form.set(some);
  }
  /** From what the fields have reported until now, also what isn't drawn yet. */
  const setContacts: SetContacts = (change) => set({ contacts: change(form.now().contacts) });

  /** False if a field is wrong: then the page goes there. */
  async function onPreview(): Promise<boolean> {
    const found = wrongContact(choice.contacts);
    setWrong(found);
    setPreviewProblem(null);
    if (found) return false;
    setIsLoading(true);
    try {
      setPreview((await api.previewEmergencyCard(choice)).card);
    } catch (err) {
      const why = (await isChangedSince(err))
        ? changedSince()
        : whyFailed(err, t("en", "emergency.edit.previewFailed"));
      setPreviewProblem(why);
      AccessibilityInfo.announceForAccessibility(why);
    }
    setIsLoading(false);
    return true;
  }

  async function onStartAgain() {
    form.discard();
    await loaded.reload();
    setPreview(null);
    setPreviewProblem(null);
    setOutdated(null);
  }

  return (
    <Screen
      head="compact"
      parts
      title={t("en", preview ? "phone.help.check" : "emergency.edit.title")}
      intro={t("en", preview ? "phone.help.check.about" : "emergency.edit.intro")}
      // Each step begins at its top, and so does what they must answer first.
      resetOn={`${preview ? "check" : "choose"} ${outdated ?? ""}`}
      foot={
        outdated || (isAsking && !preview) ? null : preview ? (
          <SaveFoot form={form} label={t("en", "emergency.preview.save")} />
        ) : (
          <PreviewFoot
            problem={previewProblem}
            wrong={wrong}
            busy={isLoading}
            onPreview={onPreview}
          />
        )
      }
    >
      {outdated ? (
        <Card style={styles.gap}>
          <Problem text={outdated} />
          <Button
            label={t("en", "phone.startAgain")}
            disabled={form.busy}
            onPress={() => void onStartAgain()}
          />
        </Card>
      ) : null}
      {preview ? (
        <>
          {/* All that the page behind the code has, in the same order. */}
          <CardView card={preview} isPreview />
          <View style={styles.gap}>
            <NumberInWords country={preview.country} />
            {preview.contacts.length > 0 ? <Text>{t("en", "phone.help.check.people")}</Text> : null}
          </View>
          <Button
            look="second"
            label={t("en", "emergency.preview.back")}
            disabled={form.busy}
            onPress={() => setPreview(null)}
          />
        </>
      ) : (
        <>
          {hadOlderDraft ? (
            <Note>
              <Said text={t("en", "phone.changedElsewhere")} />
            </Note>
          ) : null}
          <WhenLoaded of={loaded}>{() => null}</WhenLoaded>
          <Choices
            {...{ data, choice, set, setContacts, wrong, added }}
            disabled={isLoading}
            onAsking={setIsAsking}
          />
        </>
      )}
    </Screen>
  );
}

/**
 * Leads to the preview. Above it is what is wrong, and the page goes to that field. It says as much
 * as `SaveFoot` does: nothing while they type, and only which field it is with large text.
 */
function PreviewFoot({
  problem,
  wrong,
  busy,
  onPreview,
}: {
  /** Why the preview could not be loaded. */
  problem: string | null;
  wrong: Wrong | null;
  busy: boolean;
  onPreview: () => Promise<boolean>;
}) {
  const { showField } = usePage();
  const isTyping = useKeyboard();
  const isLarge = useLargeText();
  const [tried, setTried] = useState(0);
  const now = useRef(wrong);
  now.current = wrong;
  useEffect(() => {
    if (tried > 0 && now.current) showField(now.current.name, now.current.words);
  }, [tried, showField]);
  const words = !wrong
    ? problem
    : isTyping
      ? null
      : isLarge
        ? t("en", "phone.ui.lookAt", { field: wrong.field })
        : wrong.words;
  return (
    <Foot>
      {words ? <SaysInFoot text={words} most={wrong && !isLarge ? 2 : undefined} /> : null}
      <Button
        label={t("en", "emergency.edit.preview")}
        busy={busy}
        onPress={() =>
          void onPreview().then((isRight) => {
            if (!isRight) setTried((times) => times + 1);
          })
        }
      />
    </Foot>
  );
}

type SetContacts = (change: (now: EmergencyContact[]) => EmergencyContact[]) => void;
type Choosing = {
  choice: EmergencyChoice;
  set: (some: Partial<EmergencyChoice>) => void;
  disabled: boolean;
};

function Choices({
  data: { candidates, toCheck, choice: stored, savedAt },
  choice,
  set,
  setContacts,
  wrong,
  added = [],
  disabled,
  onAsking,
}: Choosing & {
  data: EmergencyCard;
  setContacts: SetContacts;
  wrong: Wrong | null;
  added: Kind[] | undefined;
  onAsking: (isAsking: boolean) => void;
}) {
  const open = candidates.filter((one) => !one.isSensitive);
  const sensitive = candidates.filter((one) => one.isSensitive);
  // By the card that is saved, and not by what they choose now: it stays marked once it is chosen.
  const later = stored && savedAt ? addedSince(stored, candidates, savedAt) : [];
  const newIds = new Set(later.map(({ id }) => id));
  return (
    <>
      <ToCheck {...toCheck} />
      <AboutYou {...{ choice, set, disabled }} />
      <IntoView stays={added.length === 0}>
        <Part title={t("en", "phone.help.records")}>
          <Rows>
            {KINDS.map(([kind, title]) => (
              <OfKind
                key={kind}
                title={t("en", title)}
                // The first thing that someone who helps asks for.
                startsOpen={kind === "allergy" || added.includes(kind)}
                all={open.filter((one) => one.kind === kind)}
                newIds={newIds}
                {...{ choice, set, disabled }}
              />
            ))}
          </Rows>
        </Part>
      </IntoView>
      {sensitive.length > 0 ? (
        <Sensitive
          candidates={sensitive}
          choice={choice}
          disabled={disabled}
          onAsking={onAsking}
          onChange={(one, on) => set({ items: withItem(choice, one, { on, sensitive: true }) })}
        />
      ) : null}
      <People {...{ choice, setContacts, wrong, disabled }} />
    </>
  );
}

function AboutYou({ choice, set, disabled }: Choosing) {
  const me = useMe();
  const dates = useDates();
  const fullName = [me.firstName, me.lastName].filter(Boolean).join(" ");
  return (
    <Part title={t("en", "emergency.edit.about")}>
      <ManyChoices
        label={t("en", "emergency.edit.about")}
        hidesLabel
        stacked
        hint={t("en", "emergency.edit.country")}
        disabled={disabled}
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
      <View style={styles.next}>
        <OneChoice
          label={t("en", "emergency.edit.bloodType")}
          hint={t("en", "emergency.edit.bloodType.hint")}
          choices={[
            { value: "", label: t("en", "emergency.edit.bloodType.none") },
            ...BLOOD_TYPES.map((value) => ({ value: value as string, label: value })),
          ]}
          value={choice.bloodType ?? ""}
          needed
          disabled={disabled}
          onChange={(value) => set({ bloodType: BLOOD_TYPES.find((one) => one === value) ?? null })}
        />
      </View>
    </Part>
  );
}

/** The records of one kind, as a fold that says how many of them are on the card. */
function OfKind({
  title,
  startsOpen,
  all,
  newIds,
  choice,
  set,
  disabled,
}: Choosing & {
  title: string;
  startsOpen: boolean;
  all: EmergencyCandidate[];
  /** Those that came after the card was saved. */
  newIds: Set<string>;
}) {
  if (all.length === 0) return <Row title={title} note={t("en", "emergency.edit.noRecords")} />;
  const chosen = all.filter((one) => isOnCard(choice, one)).map(({ id }) => id);
  const put = (on: string[]) =>
    all.reduce(
      (items, one) =>
        withItem({ ...choice, items }, one, { on: on.includes(one.id), sensitive: false }),
      choice.items,
    );
  return (
    <Fold
      title={title}
      state={t("en", "phone.help.onCard", { count: chosen.length, all: all.length })}
      startsOpen={startsOpen}
    >
      <ManyChoices
        label={title}
        hidesLabel
        stacked
        disabled={disabled}
        choices={all.map((one) => ({
          value: one.id,
          label: labelOf(one),
          ...(newIds.has(one.id) && { tag: t("en", "phone.help.new") }),
        }))}
        values={chosen}
        onChange={(on) => set({ items: put(on) })}
      />
    </Fold>
  );
}

function People({
  choice,
  setContacts,
  wrong,
  disabled,
}: Pick<Choosing, "choice" | "disabled"> & { setContacts: SetContacts; wrong: Wrong | null }) {
  const { contacts } = choice;
  const { showField } = usePage();
  // They add someone to write a name: the page goes there.
  const added = useRef(contacts.length);
  useEffect(() => {
    if (contacts.length > added.current) {
      const last = contacts.length - 1;
      showField(nameOf(last, "name"), ofPerson(last, t("en", LABELS.name)));
    }
    added.current = contacts.length;
  }, [contacts.length, showField]);
  const setOne = (index: number, some: Partial<EmergencyContact>) =>
    setContacts((now) => now.map((one, i) => (i === index ? { ...one, ...some } : one)));
  /** With the person if there are several, so that a screen reader says whose field it is. */
  const labelOfField = (index: number, part: keyof EmergencyContact) => {
    // eslint-disable-next-line security/detect-object-injection -- one of three names
    const label = t("en", LABELS[part]);
    return contacts.length > 1 ? ofPerson(index, label) : label;
  };

  return (
    <Part title={t("en", "emergency.edit.contacts")}>
      <Text>{t("en", "emergency.edit.contacts.about")}</Text>
      {contacts.map((contact, index) => {
        const field = (part: keyof EmergencyContact, after?: keyof EmergencyContact) => ({
          // eslint-disable-next-line security/detect-object-injection -- one of three names
          label: t("en", LABELS[part]),
          // The title of the card says whose it is, but not to who hears only the field.
          accessibilityLabel: labelOfField(index, part),
          name: nameOf(index, part),
          next: after && nameOf(index, after),
          // eslint-disable-next-line security/detect-object-injection -- one of three names
          value: contact[part],
          onChange: (text: string) => setOne(index, { [part]: text }),
          problem: wrong?.name === nameOf(index, part) ? wrong.problem : null,
          disabled,
        });
        return (
          // With whose fields they are, so that the page never stops below the name of the person.
          <Whole key={index}>
            <Card style={styles.gap}>
              <View style={styles.who}>
                <View style={styles.whoName}>
                  <Heading level={3}>
                    {t("en", "emergency.edit.contact", { number: index + 1 })}
                  </Heading>
                </View>
                <Button
                  look="quiet"
                  label={t("en", "record.remove")}
                  accessibilityLabel={t("en", "emergency.edit.contact.remove", {
                    number: index + 1,
                  })}
                  disabled={disabled}
                  onPress={() => setContacts((now) => now.filter((_, i) => i !== index))}
                />
              </View>
              <TextField
                {...field("name", "relation")}
                isName
                autoComplete="off"
                autoCapitalize="words"
              />
              <TextField {...field("relation", "phone")} />
              <TextField
                {...field("phone")}
                hint={t("en", "emergency.edit.contact.phoneHint")}
                keyboardType="phone-pad"
                autoComplete="off"
              />
            </Card>
          </Whole>
        );
      })}
      {contacts.length < MOST_EMERGENCY_CONTACTS ? (
        <Button
          look="second"
          label={t("en", "emergency.edit.contact.add")}
          disabled={disabled}
          onPress={() => setContacts((now) => [...now, NEW_CONTACT])}
        />
      ) : null}
    </Part>
  );
}

/**
 * Someone beside them may see the screen, so they open the list, and answer for each one. It is
 * closed again once they leave the app.
 */
function Sensitive({
  candidates,
  choice,
  disabled,
  onAsking,
  onChange,
}: {
  candidates: EmergencyCandidate[];
  choice: EmergencyChoice;
  disabled: boolean;
  /** Whether a question of this list waits for its answer. */
  onAsking: (isAsking: boolean) => void;
  onChange: (one: EmergencyCandidate, on: boolean) => void;
}) {
  const { isShown, show, hide } = useShown(true);
  const [asked, setAsked] = useState<string | null>(null);
  const question = useRef<RNText>(null);
  // Once the list is covered, its question is gone too, and not there again when it is opened.
  useEffect(() => {
    if (!isShown) setAsked(null);
  }, [isShown]);
  const isAsking = isShown && candidates.some((one) => one.id === asked && !isOnCard(choice, one));
  useEffect(() => {
    onAsking(isAsking);
    return () => onAsking(false);
  }, [isAsking, onAsking]);
  return (
    <Part title={t("en", "emergency.edit.sensitive")}>
      <Text>{t("en", "emergency.edit.sensitive.about")}</Text>
      <Button
        look="second"
        label={t("en", isShown ? "emergency.edit.sensitive.hide" : "emergency.edit.sensitive.show")}
        onPress={() => {
          if (isShown) hide();
          else show();
        }}
      />
      {(isShown ? candidates : []).map((one) => (
        <Whole key={one.id}>
          <Card style={styles.gap}>
            {isOnCard(choice, one) ? (
              <>
                <Text strong>{labelOf(one)}</Text>
                <Text>{t("en", "emergency.edit.sensitive.isOn")}</Text>
                <Button
                  look="second"
                  label={t("en", "emergency.edit.sensitive.remove")}
                  accessibilityLabel={t("en", "emergency.edit.sensitive.removeOne", {
                    name: one.name,
                  })}
                  disabled={disabled}
                  onPress={() => onChange(one, false)}
                />
              </>
            ) : asked === one.id ? (
              // With what it is about, and with both answers.
              <IntoView onThere={() => readFrom(question)}>
                <View style={styles.gap}>
                  <Text strong>{labelOf(one)}</Text>
                  <Text ref={question} variant="h3" accessibilityRole="header">
                    {t("en", "emergency.edit.sensitive.sure")}
                  </Text>
                  <Text>{t("en", "emergency.edit.sensitive.means")}</Text>
                  <Buttons>
                    <Button
                      look="second"
                      label={t("en", "emergency.edit.sensitive.add")}
                      disabled={disabled}
                      onPress={() => {
                        setAsked(null);
                        onChange(one, true);
                      }}
                    />
                    <Button
                      look="quiet"
                      label={t("en", "emergency.edit.sensitive.leaveOut")}
                      onPress={() => setAsked(null)}
                    />
                  </Buttons>
                </View>
              </IntoView>
            ) : (
              <>
                <Text strong>{labelOf(one)}</Text>
                <Button
                  look="second"
                  label={t("en", "emergency.edit.sensitive.add")}
                  accessibilityLabel={t("en", "emergency.edit.sensitive.addOne", {
                    name: one.name,
                  })}
                  disabled={disabled}
                  onPress={() => setAsked(one.id)}
                />
              </>
            )}
          </Card>
        </Whole>
      ))}
    </Part>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.s3 },
  // The next question, further from the answers above than from its own.
  next: { paddingTop: space.s3 },
  who: { flexDirection: "row", alignItems: "center", gap: space.s3 },
  whoName: { flex: 1 },
});
