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
import { useRef, useState } from "react";
import { View } from "react-native";

import { api } from "../../lib/api";
import { useDrafts } from "../../lib/drafts";
import { whyNotSurelySaved, whyTooLong } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import {
  Button,
  Checkbox,
  Empty,
  ManyChoices,
  OneChoice,
  Saved,
  SaveFoot,
  Scale,
  Screen,
  Text,
  TextField,
  useForm,
  useLoad,
  WhenLoaded,
} from "../../ui";
import { Clash } from "../cycle/parts/Clash";
import { useOnceSaved } from "../cycle/parts/use-once-saved";
import { say } from "../cycle/parts/use-page";
import { useStart } from "../cycle/parts/use-start";

import { answersInWords } from "./CheckIns";
import { checkInDraft, savingCheckIn } from "./drafts";
import { AboutMovement, IfSomethingWorriesYou } from "./Information";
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

type Today = { pregnancy: Pregnancy; today: Draft };

async function loadToday(): Promise<Today | "none"> {
  const pregnancy = (await api.listPregnancies()).find(({ endedAt }) => !endedAt);
  if (!pregnancy) return "none";
  const today = calendarDay(new Date());
  const saved = (await api.listPregnancyCheckIns(pregnancy.id)).find(({ day }) => day === today);
  return { pregnancy, today: draftOf(today, saved) };
}

export function PregnancyCheckInScreen() {
  const go = useGo();
  const loaded = useLoad(loadToday, t("en", "pregnancy.loadFailed"));
  const [done, setDone] = useState(false);
  useEarlierSave(() => setDone(true));
  const back = <Button label={t("en", "pregnancy.checkIn.back")} onPress={go.back} />;
  if (done) {
    return (
      // Another one than the form, so that it begins at the top.
      <Screen key="done" head="own" parts>
        <Saved text={t("en", "checkin.saved")}>{back}</Saved>
        <IfSomethingWorriesYou />
      </Screen>
    );
  }
  if (loaded.data && loaded.data !== "none") {
    const { pregnancy, today } = loaded.data;
    return (
      <CheckInForm
        key={pregnancy.id}
        {...{ pregnancy, today, loaded }}
        onSaved={() => setDone(true)}
      />
    );
  }
  return (
    <Screen head="compact">
      <WhenLoaded of={loaded}>
        {() => <Empty text={t("en", "pregnancy.checkIn.nobody")}>{back}</Empty>}
      </WhenLoaded>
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
}: Today & { loaded: Loaded<unknown>; onSaved: () => void }) {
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
    save: ({ note, theirs: there, ifUpdatedAt, ...rest }) =>
      api.savePregnancyCheckIn(pregnancy.id, {
        ...rest,
        note: note.trim() || null,
        // With the card on the screen, they have seen that one and replace it on purpose.
        ifUpdatedAt: there?.updatedAt ?? ifUpdatedAt,
      }),
    explain,
    onSaved,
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
