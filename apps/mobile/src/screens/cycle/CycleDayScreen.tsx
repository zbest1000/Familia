import { t } from "@familia/copy";
import {
  CycleBleeding,
  CycleBody,
  CycleMood,
  isEmptyCycleDay,
  todayHere,
  type CycleAnswers,
  type CycleCalendar,
  type CycleDay,
} from "@familia/domain";
import { changedSince, isCycleOff, isNotFound } from "@familia/sdk";
import { space } from "@familia/tokens";
import { StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { useDrafts } from "../../lib/drafts";
import { sayNext } from "../../lib/say-next";
import { useLocale } from "../../lib/signed-in";
import { whyNotSurelySaved } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import {
  Empty,
  Lead,
  ManyChoices,
  OneChoice,
  SaveFoot,
  Scale,
  Screen,
  useForm,
  WhenLoaded,
} from "../../ui";

import { answersOf, draftName, draftOf, isUnsaved, type DayDraft } from "./drafts";
import { useDayInWords, useNearDay } from "./Estimates";
import { AskFirst } from "./parts/AskFirst";
import { Clash } from "./parts/Clash";
import { goneIsFine } from "./parts/use-ask";
import { useStart } from "./parts/use-start";
import { useCycle } from "./use-cycle";

import type { ScreenProps } from "../../features/types";
import type { Loaded } from "../../lib/use-load";

/** The date is only in the memory of the app, as all that is said about the day. */
export function CycleDayScreen({ route }: ScreenProps<{ date: string }>) {
  const { date } = route.params;
  const calendar = useCycle();
  const nearDay = useNearDay()(date);
  const hasDraft = useDrafts().all.get(draftName(date))?.values !== undefined;
  if (calendar.data?.on) {
    const saved = calendar.data.days.find((day) => day.date === date);
    return <Day {...{ date, saved, calendar }} loaded={calendar.data} />;
  }
  return (
    <Screen head="own" title={nearDay}>
      <Title date={date} />
      <WhenLoaded of={calendar}>
        {() => <Empty text={t("en", hasDraft ? "cycle.day.turnedOff" : "cycle.past.off")} />}
      </WhenLoaded>
    </Screen>
  );
}

/** The day in words, with its day of the week above it. */
function Title({ date }: { date: string }) {
  const locale = useLocale();
  const inWords = useDayInWords();
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(
    new Date(`${date}T00:00:00.000Z`),
  );
  return (
    <Lead
      above={date === todayHere() ? `${t("en", "phone.ui.today")}, ${weekday}` : weekday}
      name={inWords(date)}
      below={t("en", "cycle.day.how")}
    />
  );
}

/** "Medium, Cramps, Pain 4 of 10" */
const inShort = ({ bleeding, body, mood, pain }: CycleAnswers): string =>
  [
    ...(bleeding ? [t("en", `cycle.bleeding.${bleeding}`)] : []),
    ...body.map((sign) => t("en", `cycle.body.${sign}`)),
    ...mood.map((one) => t("en", `cycle.mood.${one}`)),
    ...(pain === null ? [] : [t("en", "phone.body.pain", { pain })]),
  ].join(", ");

/**
 * All that is said about one day. Every answer can be left out. It is saved with a button and
 * not with each tap, so that a tap by mistake is never kept.
 */
function Day({
  date,
  saved: found,
  calendar,
  loaded,
}: {
  date: string;
  saved: CycleDay | undefined;
  calendar: Loaded<CycleCalendar>;
  loaded: CycleCalendar;
}) {
  const go = useGo();
  const nearDay = useNearDay()(date);
  const { reload } = calendar;
  const { change } = useDrafts();
  const name = draftName(date);
  const [saved, take] = useStart(loaded, found);

  const form = useForm<DayDraft>({
    name,
    start: draftOf(saved),
    check: (answers) =>
      isEmptyCycleDay(answers)
        ? { field: null, message: t("en", saved ? "phone.body.cleared" : "cycle.day.nothing") }
        : null,
    save: ({ seen, theirs: there, ...answers }) =>
      // With the card on the screen, they have seen that one and replace it on purpose.
      api.saveCycleDay({ ...answers, date, ifUpdatedAt: there?.updatedAt ?? seen }),
    explain,
    onSaved: () => {
      sayNext(t("en", "phone.body.daySaved", { date: nearDay }));
      go.back();
    },
  });
  const { values, busy } = form;
  const { theirs } = values;

  /** Keeps what they chose, with what else is new. */
  const keepWith = (some: Pick<DayDraft, "theirs"> & Partial<DayDraft>) =>
    change(name, { values: { ...values, ...some } });

  /** What to say about a save that failed, after getting what the API has now. */
  async function explain(err: unknown): Promise<string> {
    const now = (await changedSince(err)) as CycleDay | null;
    if (now) {
      keepWith({ theirs: now });
      await reload();
      return t("en", "cycle.day.changed");
    }
    if (await isCycleOff(err)) {
      await reload();
      return t("en", "cycle.day.turnedOff");
    }
    if (isNotFound(err)) {
      keepWith({ seen: null, theirs: null });
      await reload();
      return t("en", "cycle.day.gone");
    }
    return whyNotSurelySaved(err, {
      failed: t("en", "cycle.day.failed"),
      unsure: t("en", "cycle.day.unsure"),
    });
  }

  function set(some: Partial<CycleAnswers>) {
    const next = { ...values, ...answersOf({ ...values, ...some }) };
    // As it was: then there is nothing to keep. Not while the card asks: only they answer that.
    if (!theirs && values.seen === (saved?.updatedAt ?? null) && !isUnsaved(next, saved))
      form.discard();
    else form.set(next);
  }

  return (
    <Screen
      head="own"
      // Which day it is, also where the questions have pushed its name away.
      title={nearDay}
      // What they must answer stands at the top, so the page goes there.
      resetOn={theirs?.updatedAt ?? ""}
      foot={theirs ? null : <SaveFoot form={form} label={t("en", "cycle.day.save")} />}
    >
      <View style={styles.questions}>
        <Title date={date} />
        <WhenLoaded of={calendar}>
          {() => (
            <>
              {theirs ? (
                <Clash
                  text={t("en", "cycle.day.changed")}
                  theirs={inShort(theirs)}
                  form={form}
                  save={t("en", "cycle.day.save")}
                  onTheirs={() => {
                    take(theirs);
                    form.discard();
                  }}
                />
              ) : null}
              {/* Not while it saves: what is saved is always what is on the screen. */}
              <OneChoice
                label={t("en", "cycle.day.bleeding")}
                choices={CycleBleeding.options.map((value) => ({
                  value,
                  label: t("en", `cycle.bleeding.${value}`),
                }))}
                value={values.bleeding}
                disabled={busy}
                onChange={(bleeding) => set({ bleeding: bleeding ?? null })}
              />
              <Scale
                label={t("en", "cycle.day.pain")}
                from={0}
                low={t("en", "cycle.pain.none")}
                high={t("en", "cycle.pain.worst")}
                value={values.pain ?? undefined}
                disabled={busy}
                onChange={(pain) => set({ pain: pain ?? null })}
              />
              <ManyChoices
                label={t("en", "cycle.day.body")}
                choices={CycleBody.options.map((value) => ({
                  value,
                  label: t("en", `cycle.body.${value}`),
                }))}
                values={values.body}
                disabled={busy}
                onChange={(body) => set({ body })}
              />
              <ManyChoices
                label={t("en", "cycle.day.mood")}
                choices={CycleMood.options.map((value) => ({
                  value,
                  label: t("en", `cycle.mood.${value}`),
                }))}
                values={values.mood}
                disabled={busy}
                onChange={(mood) => set({ mood })}
              />
              {saved && !busy ? (
                <AskFirst
                  key={saved.id}
                  look="quiet"
                  open={t("en", "cycle.day.delete")}
                  title={t("en", "phone.body.deleteDay")}
                  text={t("en", "cycle.day.delete.about")}
                  yes={t("en", "cycle.day.delete")}
                  no={t("en", "cycle.delete.no")}
                  failed={t("en", "cycle.delete.failed")}
                  reload={reload}
                  send={() => api.deleteCycleDay(saved.id).catch(goneIsFine)}
                  isDone={async () => {
                    const { days } = await api.getCycle();
                    return days.every(({ id }) => id !== saved.id);
                  }}
                  onDone={() => {
                    form.discard();
                    sayNext(t("en", "phone.body.dayDeleted"));
                    go.back();
                  }}
                />
              ) : null}
            </>
          )}
        </WhenLoaded>
      </View>
    </Screen>
  );
}

// Further from the next question than from its own answer.
const styles = StyleSheet.create({ questions: { gap: space.s6 } });
