import { t } from "@familia/copy";
import {
  CycleBleeding,
  CycleBody,
  CycleMood,
  isEmptyCycleDay,
  type CycleAnswers,
  type CycleDay,
} from "@familia/domain";
import { changedSince, isCycleOff, isNotFound } from "@familia/sdk";
import { space } from "@familia/tokens";
import { useState } from "react";
import { StyleSheet } from "react-native";

import { api } from "../../lib/api";
import { useDrafts } from "../../lib/drafts";
import { whyNotSurelySaved } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import {
  Button,
  Card,
  Empty,
  Heading,
  ManyChoices,
  OneChoice,
  SaveButton,
  Screen,
  Text,
  useForm,
  WhenLoaded,
} from "../../ui";

import { answersOf, draftName, draftOf, isUnsaved, type DayDraft } from "./drafts";
import { useDayInWords } from "./Estimates";
import { AskFirst } from "./parts/AskFirst";
import { say } from "./parts/use-page";
import { useCycle } from "./use-cycle";

import type { ScreenProps } from "../../features/types";

/** The date is only in the memory of the app, as all that is said about the day. */
export function CycleDayScreen({ route }: ScreenProps<{ date: string }>) {
  const { date } = route.params;
  const calendar = useCycle();
  const hasDraft = useDrafts().all.get(draftName(date))?.values !== undefined;
  return (
    <Screen head="own">
      <WhenLoaded of={calendar}>
        {({ on, days }) =>
          on ? (
            <Day
              date={date}
              saved={days.find((day) => day.date === date)}
              reload={calendar.reload}
            />
          ) : (
            <Empty text={t("en", hasDraft ? "cycle.day.turnedOff" : "cycle.past.off")} />
          )
        }
      </WhenLoaded>
    </Screen>
  );
}

/** "Medium, Cramps, Pain 4" */
const inShort = ({ bleeding, body, mood, pain }: CycleAnswers): string =>
  [
    ...(bleeding ? [t("en", `cycle.bleeding.${bleeding}`)] : []),
    ...body.map((sign) => t("en", `cycle.body.${sign}`)),
    ...mood.map((one) => t("en", `cycle.mood.${one}`)),
    ...(pain === null ? [] : [t("en", "cycle.day.pain.said", { pain })]),
  ].join(", ");

const PAIN_ENDS: Record<number, string> = {
  0: `0 ${t("en", "cycle.pain.none")}`,
  10: `10 ${t("en", "cycle.pain.worst")}`,
};
const PAIN = Array.from({ length: 11 }, (_, score) => ({
  value: score,
  // eslint-disable-next-line security/detect-object-injection -- a number of ours
  label: PAIN_ENDS[score] ?? String(score),
}));

/**
 * All that is said about one day. Every answer can be left out. It is saved with a button and
 * not with each tap, so that a tap by mistake is never kept.
 */
function Day({
  date,
  saved,
  reload,
}: {
  date: string;
  saved: CycleDay | undefined;
  reload: () => Promise<void>;
}) {
  const go = useGo();
  const inWords = useDayInWords();
  const { change } = useDrafts();
  const name = draftName(date);
  /** What was saved for the day somewhere else meanwhile. */
  const [theirs, setTheirs] = useState<CycleDay | null>(null);

  const form = useForm<DayDraft>({
    name,
    start: draftOf(saved),
    check: (answers) =>
      isEmptyCycleDay(answers)
        ? { field: null, message: t("en", saved ? "cycle.day.cleared" : "cycle.day.nothing") }
        : null,
    save: ({ seen, ...answers }) => api.saveCycleDay({ ...answers, date, ifUpdatedAt: seen }),
    explain,
    onSaved: () => {
      say(t("en", "cycle.day.saved"));
      go.back();
    },
  });
  const { values, busy } = form;

  /** Keeps what they chose, and takes over which version they have seen now. */
  const keepAs = (seen: string | null) => change(name, { values: { ...values, seen } });

  /** What to say about a save that failed, after getting what the API has now. */
  async function explain(err: unknown): Promise<string> {
    const now = (await changedSince(err)) as CycleDay | null;
    if (now) {
      keepAs(now.updatedAt);
      setTheirs(now);
      await reload();
      return t("en", "cycle.day.changed");
    }
    if (await isCycleOff(err)) {
      await reload();
      return t("en", "cycle.day.turnedOff");
    }
    if (isNotFound(err)) {
      keepAs(null);
      await reload();
      return t("en", "cycle.day.gone");
    }
    return whyNotSurelySaved(err, {
      failed: t("en", "cycle.day.failed"),
      unsure: t("en", "cycle.day.unsure"),
    });
  }

  function set(some: Partial<CycleAnswers>) {
    const next = { ...answersOf({ ...values, ...some }), seen: values.seen };
    // As it was: then there is nothing to keep.
    if (values.seen === (saved?.updatedAt ?? null) && !isUnsaved(next, saved)) form.discard();
    else form.set(next);
  }

  async function remove(id: string) {
    try {
      await api.deleteCycleDay(id);
    } catch (err) {
      // Gone already is what they asked for.
      if (!isNotFound(err)) throw err;
    }
    form.discard();
    say(t("en", "cycle.day.deleted"));
    go.back();
  }

  return (
    <>
      <Heading level={1}>{inWords(date)}</Heading>
      <Text emphasis="secondary">{t("en", "cycle.day.how")}</Text>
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
      <OneChoice
        label={t("en", "cycle.day.pain")}
        choices={PAIN}
        value={values.pain}
        disabled={busy}
        onChange={(pain) => set({ pain: pain ?? null })}
      />
      {theirs ? (
        <Card style={styles.card}>
          <Text>{t("en", "form.clash.there", { value: inShort(theirs) })}</Text>
          <Button
            look="second"
            label={t("en", "form.clash.theirs")}
            disabled={busy}
            onPress={() => {
              form.discard();
              setTheirs(null);
            }}
          />
        </Card>
      ) : null}
      <SaveButton form={form} label={t("en", "cycle.day.save")} />
      {saved && !busy ? (
        <AskFirst
          key={saved.id}
          open={t("en", "cycle.day.delete")}
          title={t("en", "cycle.day.delete.title")}
          yes={t("en", "cycle.day.delete")}
          no={t("en", "cycle.delete.no")}
          failed={t("en", "cycle.delete.failed")}
          onYes={() => remove(saved.id)}
        >
          <Text>{t("en", "cycle.day.delete.about")}</Text>
        </AskFirst>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({ card: { gap: space.s2 } });
