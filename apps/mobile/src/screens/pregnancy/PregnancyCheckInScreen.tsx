import { t } from "@familia/copy";
import {
  asksAboutMovement,
  calendarDay,
  PregnancyFeeling,
  PregnancyMovement,
  PregnancyPain,
  type Pregnancy,
  type PregnancyCheckIn,
} from "@familia/domain";
import { changedSince, isConflict, isNotFound } from "@familia/sdk";
import { space } from "@familia/tokens";
import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { useDrafts } from "../../lib/drafts";
import { inOneLine } from "../../lib/one-line";
import { whyNotSurelySaved, whyTooLong } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import {
  Button,
  Checkbox,
  Empty,
  Heading,
  ManyChoices,
  OneChoice,
  SaveFoot,
  Scale,
  Screen,
  SkyStrip,
  Text,
  TextField,
  useForm,
  useLoad,
  useTimeOfDay,
  WhenLoaded,
} from "../../ui";
import { Clash } from "../cycle/parts/Clash";
import { useOnceSaved } from "../cycle/parts/use-once-saved";
import { say } from "../cycle/parts/use-page";
import { useStart } from "../cycle/parts/use-start";

import { answersInWords, inShort } from "./CheckIns";
import { checkInDraft, savingCheckIn } from "./drafts";
import { AboutMovement, IfSomethingWorriesYou } from "./Information";
import { useIsMissing } from "./use-is-missing";
import { useDateInWords } from "./words";

import type { Loaded } from "../../lib/use-load";

type Answers = {
  feeling: PregnancyFeeling | null;
  pains: PregnancyPain[];
  pain: number | null;
  movement: PregnancyMovement | null;
  note: string;
  tellDoctor: boolean;
};
/**
 * With the day it is for: a form that is open at midnight stays about the day it began. And with
 * what was saved for it somewhere else meanwhile, until they say which one is right: so they are
 * still asked if they leave and come back.
 */
type Draft = Answers & {
  day: string;
  ifUpdatedAt: string | null;
  theirs: PregnancyCheckIn | null;
};

const isNothing = ({ feeling, pains, pain, movement, note }: Answers) =>
  [feeling, pain, movement].every((answer) => answer === null) &&
  pains.length === 0 &&
  !note.trim();

const draftOf = (day: string, saved?: PregnancyCheckIn): Draft => ({
  feeling: saved?.feeling ?? null,
  pains: saved?.pains ?? [],
  pain: saved?.pain ?? null,
  movement: saved?.movement ?? null,
  note: saved?.note ?? "",
  tellDoctor: saved?.tellDoctor ?? false,
  day,
  ifUpdatedAt: saved?.updatedAt ?? null,
  theirs: null,
});

type Found = { pregnancy: Pregnancy; today: Draft };

async function loadToday(): Promise<Found | "none"> {
  const pregnancy = (await api.listPregnancies()).find(({ endedAt }) => !endedAt);
  if (!pregnancy) return "none";
  const today = calendarDay(new Date());
  const saved = (await api.listPregnancyCheckIns(pregnancy.id)).find(({ day }) => day === today);
  return { pregnancy, today: draftOf(today, saved) };
}

export function PregnancyCheckInScreen() {
  // What they said, in a few words. Null for one that was saved after they had left the form.
  const [done, setDone] = useState<{ says: string[] | null } | null>(null);
  // A new one each time, which begins with what is saved now.
  const [turn, setTurn] = useState(0);
  useEarlierSave(() => setDone({ says: null }));
  if (!done) return <Today key={turn} onSaved={(says) => setDone({ says })} />;
  return (
    <SavedToday
      says={done.says}
      onCorrect={() => {
        setTurn(turn + 1);
        setDone(null);
      }}
    />
  );
}

function Today({ onSaved }: { onSaved: (says: string[]) => void }) {
  const go = useGo();
  const loaded = useLoad(loadToday, t("en", "phone.body.loadFailed"));
  const isMissing = useIsMissing(loaded);
  if (loaded.data && loaded.data !== "none") {
    const { pregnancy, today } = loaded.data;
    return <CheckInForm key={pregnancy.id} {...{ pregnancy, today, loaded, onSaved }} />;
  }
  return (
    <Screen head="compact">
      <WhenLoaded of={loaded}>
        {() => (
          <Empty text={t("en", "pregnancy.checkIn.nobody")}>
            <Button label={t("en", "pregnancy.checkIn.back")} onPress={go.back} />
          </Empty>
        )}
      </WhenLoaded>
      {/* Known without a connection too. */}
      {isMissing ? <IfSomethingWorriesYou /> : null}
    </Screen>
  );
}

/** The same page as after the check-in of every day. What to do if something worries them stays. */
function SavedToday({ says, onCorrect }: { says: string[] | null; onCorrect: () => void }) {
  const go = useGo();
  const time = useTimeOfDay();
  const title = t("en", "checkin.saved");
  return (
    // Another one than the form, so that it begins at the top.
    <Screen key="done" head="own" title={title}>
      <SkyStrip time={time} />
      <View style={styles.words}>
        <Heading level={1}>{title}</Heading>
        {says?.length ? (
          <Text emphasis="secondary" accessibilityLabel={says.join(", ")}>
            {inOneLine(says)}
          </Text>
        ) : null}
      </View>
      <View style={styles.next}>
        <Button label={t("en", "phone.day.done")} onPress={go.back} />
        <Button look="quiet" label={t("en", "phone.day.correct")} onPress={onCorrect} />
      </View>
      <IfSomethingWorriesYou />
    </Screen>
  );
}

/**
 * They can leave while it saves, and come back before the answer. The form that sent it is gone
 * then and says nothing, and this one began before the answer: it must not be filled in again.
 */
function useEarlierSave(onSaved: () => void) {
  const { all } = useDrafts();
  const saving = savingCheckIn(all);
  const earlier = useRef(saving);
  useOnceSaved(saving !== undefined, () => {
    if (!earlier.current) return;
    const draft = all.get(earlier.current);
    // The next one is sent by this form.
    earlier.current = undefined;
    if (!draft) onSaved();
    say(draft?.problem?.message ?? t("en", "checkin.saved"));
  });
}

function CheckInForm({
  pregnancy,
  today: found,
  loaded,
  onSaved,
}: Found & { loaded: Loaded<unknown>; onSaved: (says: string[]) => void }) {
  const sent = useRef<string[]>([]);
  const { day: inWords } = useDateInWords();
  const { change } = useDrafts();
  const name = checkInDraft(pregnancy.id);
  const noteLabel = t("en", "pregnancy.checkIn.note");
  const [today, take] = useStart(found, found);

  const form = useForm<Draft>({
    name,
    start: today,
    check: (answers) => {
      if (isNothing(answers)) return { field: null, message: t("en", "checkin.nothing") };
      const tooLong = whyTooLong(noteLabel, answers.note, "checkInNote");
      return tooLong ? { field: "note", message: tooLong } : null;
    },
    save: ({ note: typed, theirs: there, ifUpdatedAt, ...rest }) => {
      const note = typed.trim() || null;
      sent.current = inShort({ ...rest, note });
      return api.savePregnancyCheckIn(pregnancy.id, {
        ...rest,
        note,
        // With the card on the screen, they have seen that one and replace it on purpose.
        ifUpdatedAt: there?.updatedAt ?? ifUpdatedAt,
      });
    },
    explain,
    onSaved: () => onSaved(sent.current),
  });
  const { values, busy } = form;
  const { theirs } = values;

  async function explain(err: unknown): Promise<string> {
    const now = (await changedSince(err)) as PregnancyCheckIn | null;
    if (now) {
      change(name, { values: { ...values, theirs: now } });
      return t("en", "pregnancy.checkIn.changedSince");
    }
    if (isConflict(err) || isNotFound(err)) return t("en", "pregnancy.checkIn.ended");
    return whyNotSurelySaved(err, {
      failed: t("en", "checkin.failed"),
      unsure: t("en", "checkin.unsure"),
    });
  }

  function set(some: Partial<Answers>) {
    const next = { ...values, ...some };
    const isNew = isNothing(next) && !next.tellDoctor && next.ifUpdatedAt === null;
    // As it was: then there is nothing to keep, and tomorrow begins with tomorrow. Not while the
    // card asks which one to keep: only they answer that.
    if (theirs) form.set(some);
    else if (isNew || JSON.stringify(next) === JSON.stringify(today)) form.discard();
    else form.set(some);
  }

  const asksMovement = values.movement !== null || asksAboutMovement(pregnancy.dueDate, values.day);

  return (
    <Screen
      head="compact"
      intro={t("en", "pregnancy.checkIn.day", { date: inWords(values.day) })}
      // What they must answer stands at the top, so the page goes there.
      resetOn={theirs?.updatedAt ?? ""}
      foot={theirs ? null : <SaveFoot form={form} label={t("en", "pregnancy.checkIn.save")} />}
    >
      <WhenLoaded of={loaded}>
        {() => (
          <>
            {theirs ? (
              <Clash
                text={t("en", "pregnancy.checkIn.changedSince")}
                theirs={[...answersInWords(theirs), theirs.note].filter(Boolean).join(". ")}
                form={form}
                save={t("en", "pregnancy.checkIn.save")}
                onTheirs={() => {
                  take(draftOf(theirs.day, theirs));
                  form.discard();
                }}
              />
            ) : null}
            {/* Not while it saves: what is saved is always what is on the screen. */}
            <OneChoice
              label={t("en", "pregnancy.checkIn.feeling")}
              choices={PregnancyFeeling.options.map((value) => ({
                value,
                label: t("en", `pregnancy.feeling.${value}`),
              }))}
              value={values.feeling}
              disabled={busy}
              onChange={(feeling) => set({ feeling: feeling ?? null })}
            />
            <ManyChoices
              label={t("en", "pregnancy.checkIn.pains")}
              choices={PregnancyPain.options.map((value) => ({
                value,
                label: t("en", `pregnancy.pains.${value}`),
              }))}
              values={values.pains}
              disabled={busy}
              // In one order, as they are saved.
              onChange={(pains) =>
                set({ pains: PregnancyPain.options.filter((one) => pains.includes(one)) })
              }
            />
            <Scale
              label={t("en", "pregnancy.checkIn.pain")}
              from={0}
              low={t("en", "cycle.pain.none")}
              high={t("en", "cycle.pain.worst")}
              value={values.pain ?? undefined}
              disabled={busy}
              onChange={(pain) => set({ pain: pain ?? null })}
            />
            {asksMovement ? (
              <>
                <OneChoice
                  label={t("en", "pregnancy.checkIn.movement")}
                  choices={PregnancyMovement.options.map((value) => ({
                    value,
                    label: t("en", `pregnancy.movement.${value}`),
                  }))}
                  value={values.movement}
                  disabled={busy}
                  onChange={(movement) => set({ movement: movement ?? null })}
                />
                <AboutMovement />
              </>
            ) : null}
            <TextField
              name="note"
              label={noteLabel}
              value={values.note}
              lines={3}
              disabled={busy}
              problem={form.problemOf("note")}
              onChange={(note) => set({ note })}
            />
            <View>
              <Checkbox
                label={t("en", "pregnancy.checkIn.tellDoctor")}
                isOn={values.tellDoctor}
                disabled={busy}
                onChange={(tellDoctor) => set({ tellDoctor })}
              />
              <Text variant="bodySmall" emphasis="secondary">
                {t("en", "pregnancy.checkIn.tellDoctorAbout")}
              </Text>
            </View>
            <IfSomethingWorriesYou />
          </>
        )}
      </WhenLoaded>
    </Screen>
  );
}

const styles = StyleSheet.create({
  words: { gap: space.s2, paddingTop: space.s2 },
  next: { gap: space.s2, paddingTop: space.s2 },
});
