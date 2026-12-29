import { t } from "@familia/copy";
import {
  calendarDay,
  PregnancyEndReason,
  progressOn,
  type Pregnancy,
  type PregnancyProgress,
} from "@familia/domain";
import { isConflict } from "@familia/sdk";
import { space } from "@familia/tokens";
import { useIsFocused } from "@react-navigation/native";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { useDrafts } from "../../lib/drafts";
import { whyFailed } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import {
  Button,
  Fold,
  Lead,
  OneChoice,
  Part,
  Problem,
  Row,
  Rows,
  Said,
  SaveButton,
  SaveFoot,
  Screen,
  Switch,
  Text,
  useLoad,
  WhenLoaded,
  Whole,
} from "../../ui";
import { AskFirst } from "../cycle/parts/AskFirst";
import { goneIsFine, useAsk } from "../cycle/parts/use-ask";
import { useOnceSaved } from "../cycle/parts/use-once-saved";
import { say, usePage } from "../cycle/parts/use-page";

import { CheckIns } from "./CheckIns";
import { DATE_FIELDS, DateQuestions, useDateForm } from "./DateForm";
import { checkInDraft, dateDraft, useForgetUnsaved } from "./drafts";
import { CommonlyOffered, IfSomethingWorriesYou, WarningSigns } from "./Information";
import { useIsMissing } from "./use-is-missing";
import { WeekLine } from "./WeekLine";
import { progressInWords, useDateInWords } from "./words";

/** What the parts of the screen do once something has changed: all of it again, and a word. */
type Change = (said: string) => Promise<void>;
type Reload = () => Promise<void>;
type StartForm = ReturnType<typeof useDateForm>;

/** The person follows a pregnancy here, and nobody else can see it. */
export function PregnancyScreen() {
  const all = useLoad(() => api.listPregnancies(), t("en", "phone.body.loadFailed"));
  const isMissing = useIsMissing(all);
  const page = usePage();
  const onChange: Change = async (text) => {
    await all.reload();
    page.turn(text);
  };
  const start = useDateForm({
    onSave: async (dates) => {
      try {
        await api.startPregnancy(dates);
      } catch (err) {
        if (!isConflict(err)) throw err;
        return t("en", "pregnancy.start.taken");
      }
      return t("en", "state.saved");
    },
    onSaved: (said) => void onChange(said),
  });
  return (
    <Screen
      key={page.key}
      said={page.said}
      intro={t("en", "phone.body.private")}
      parts
      foot={
        // Only where starting is what the page is for.
        all.data?.length === 0 ? (
          <SaveFoot form={start} label={t("en", "pregnancy.start.button")} />
        ) : null
      }
    >
      <WhenLoaded of={all}>
        {(list) => <All all={list} start={start} onChange={onChange} reload={all.reload} />}
      </WhenLoaded>
      {/* These are words of the app itself. Someone who is worried needs them without a connection too. */}
      {isMissing ? (
        <>
          <IfSomethingWorriesYou />
          <WarningSigns />
        </>
      ) : null}
    </Screen>
  );
}

function All({
  all,
  start,
  onChange,
  reload,
}: {
  all: Pregnancy[];
  start: StartForm;
  onChange: Change;
  reload: Reload;
}) {
  const current = all.find(({ endedAt }) => !endedAt);
  // The one that ended last comes first.
  const ended = all.filter(({ endedAt }) => endedAt);
  if (current) {
    return (
      <>
        <Current key={current.id} pregnancy={current} onChange={onChange} reload={reload} />
        {ended.map((one) => (
          <Ended key={one.id} pregnancy={one} {...{ onChange, reload }} />
        ))}
      </>
    );
  }
  const [last, ...earlier] = ended;
  if (!last) {
    return (
      <>
        <Part title={t("en", "pregnancy.start.title")}>
          <Text>{t("en", "pregnancy.start.about")}</Text>
          <DateQuestions form={start} />
        </Part>
        <IfSomethingWorriesYou />
      </>
    );
  }
  return (
    <>
      <Ended key={last.id} pregnancy={last} canGoOn {...{ onChange, reload }} />
      <WarningSigns isEnded isOver={last.endReason === "birth" || last.endReason === "loss"} />
      <IfSomethingWorriesYou />
      {earlier.map((one) => (
        <Ended key={one.id} pregnancy={one} {...{ onChange, reload }} />
      ))}
      <StartAnother form={start} />
    </>
  );
}

/** Closed, at the end of the page: nobody has to see a new form after one that ended. */
function StartAnother({ form }: { form: StartForm }) {
  const hasDraft = useDrafts().all.has(dateDraft(null));
  return (
    <Whole>
      <Fold title={t("en", "phone.body.another")} mustOpen={hasDraft} holds={DATE_FIELDS}>
        <Text>{t("en", "pregnancy.start.about")}</Text>
        <DateQuestions form={form} />
        <SaveButton form={form} label={t("en", "pregnancy.start.button")} />
      </Fold>
    </Whole>
  );
}

/** How far it is, or null once nothing is counted any more. */
function progressToday(dueDate: string): PregnancyProgress | null {
  const today = calendarDay(new Date());
  const progress = progressOn(dueDate, today);
  if (progress || dueDate < today) return progress;
  // The first day may still be tomorrow here, if they gave the date in another time zone.
  return { weeks: 0, days: 0, trimester: 1, daysLeft: 280 };
}

/** The week, the date that it is counted to, and where that is on the way. */
function Now({ dueDate, progress }: { dueDate: string; progress: PregnancyProgress | null }) {
  const { day } = useDateInWords();
  const date = day(dueDate);
  if (!progress) return <Text>{t("en", "phone.body.duePassed", { date })}</Text>;
  const { weeks, trimester } = progress;
  const inPart = t("en", `pregnancy.trimester.${trimester}`);
  // "Week 20" says it already, unless there are days too.
  const exactly = progressInWords(progress);
  const isWhole = weeks === 0 || progress.days === 0;
  return (
    <>
      <Lead
        above={t("en", "pregnancy.now")}
        // Before the first whole week there is no number yet.
        number={weeks === 0 ? exactly : t("en", "phone.body.week", { week: weeks })}
        below={isWhole ? inPart : `${exactly}. ${inPart}`}
      />
      <View style={styles.due}>
        <Text strong>{t("en", "pregnancy.due", { date })}</Text>
        <Text variant="bodySmall" emphasis="secondary">
          {t("en", "pregnancy.due.estimate")}
        </Text>
      </View>
      <WeekLine weeks={weeks} />
    </>
  );
}

function Current({
  pregnancy,
  onChange,
  reload,
}: {
  pregnancy: Pregnancy;
  onChange: Change;
  reload: Reload;
}) {
  const go = useGo();
  const { id, dueDate } = pregnancy;
  const progress = progressToday(dueDate);
  return (
    <>
      <View style={styles.now}>
        <Now {...{ dueDate, progress }} />
        <LeftCheckIn pregnancyId={id} />
        <Button label={t("en", "pregnancy.checkIn.title")} onPress={() => go.to("WeeksCheckIn")} />
      </View>
      <WarningSigns />
      <IfSomethingWorriesYou />
      <CommonlyOffered progress={progress} />

      <Whole>
        <Part title={t("en", "pregnancy.checkIns")}>
          <CheckIns pregnancyId={id} />
        </Part>
      </Whole>

      <Part title={t("en", "pregnancy.settings")}>
        <HomeSwitch pregnancy={pregnancy} reload={reload} />
        <Rows>
          <ChangeDate pregnancy={pregnancy} onChange={onChange} />
          <End pregnancy={pregnancy} onChange={onChange} />
        </Rows>
        <DeleteAll {...{ pregnancy, onChange, reload }} />
      </Part>
    </>
  );
}

function ChangeDate({ pregnancy, onChange }: { pregnancy: Pregnancy; onChange: Change }) {
  const { id, basis, basisDate } = pregnancy;
  const hasDraft = useDrafts().all.has(dateDraft(id));
  const before = { id, basis, date: basisDate };
  const form = useDateForm({
    before,
    onSave: async (dates) => {
      await api.updatePregnancy(id, { dates });
      return t("en", "pregnancy.date.saved");
    },
    onSaved: (said) => void onChange(said),
  });
  return (
    <Whole>
      <Fold title={t("en", "pregnancy.date.change")} mustOpen={hasDraft} holds={DATE_FIELDS}>
        <DateQuestions form={form} before={before} />
        {/* The page has its main button already. */}
        <SaveButton form={form} label={t("en", "pregnancy.date.save")} look="second" />
      </Fold>
    </Whole>
  );
}

/**
 * A check-in that they left before it was saved: that it isn't yet, and then how it ended. It looks as
 * a day of the calendar does then, and stands above the button that leads to the same form.
 */
function LeftCheckIn({ pregnancyId }: { pregnancyId: string }) {
  const go = useGo();
  const {
    values,
    tried,
    problem,
    busy = false,
  } = useDrafts().all.get(checkInDraft(pregnancyId)) ?? {};
  const [isSaved, setIsSaved] = useState(false);
  useOnceSaved(busy, () => {
    setIsSaved(!problem);
    // `Said` is read aloud by itself.
    if (problem) say(problem.message);
  });
  // Once they leave the page, it is no longer news.
  const isHere = useIsFocused();
  useEffect(() => {
    if (!isHere) setIsSaved(false);
  }, [isHere]);

  // Also one that they sent again as it was: nothing was typed then.
  if (values === undefined && !tried) {
    return <Said text={isSaved ? t("en", "checkin.saved") : null} />;
  }
  return (
    <View style={styles.left}>
      <Rows>
        <Row
          title={t("en", "phone.body.checkIn.unsaved")}
          note={t("en", "phone.body.unsaved.open")}
          onPress={() => go.to("WeeksCheckIn")}
        />
      </Rows>
      <Problem text={problem?.message ?? null} isUnsure={problem?.isUnsure ?? false} />
    </View>
  );
}

function HomeSwitch({
  pregnancy: { id, showOnHome },
  reload,
}: {
  pregnancy: Pregnancy;
  reload: Reload;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function onSwitch(isOn: boolean) {
    setBusy(true);
    setProblem(null);
    try {
      await api.updatePregnancy(id, { showOnHome: isOn });
      await reload();
    } catch (err) {
      setProblem(say(whyFailed(err, t("en", "pregnancy.home.failed"))));
    }
    setBusy(false);
  }

  return (
    <View>
      <Switch
        label={t("en", "pregnancy.home.switch")}
        note={t("en", "pregnancy.home.about")}
        isOn={showOnHome}
        busy={busy}
        onChange={(isOn) => void onSwitch(isOn)}
      />
      <Problem text={problem} />
    </View>
  );
}

const REASONS = [...PregnancyEndReason.options, "none"] as const;

const isEnded = async (id: string) =>
  (await api.listPregnancies()).every((one) => one.id !== id || one.endedAt !== null);

/** In place and not in a sheet: this can be taken back, with "Follow it again". */
function End({ pregnancy: { id, ...rest }, onChange }: { pregnancy: Pregnancy; onChange: Change }) {
  const forgetUnsaved = useForgetUnsaved({ id, ...rest });
  const [reason, setReason] = useState<(typeof REASONS)[number] | null>(null);
  const { busy, problem, again, yes } = useAsk({
    // Not answered is the same as not said.
    send: () => api.updatePregnancy(id, { end: { reason: reason === "none" ? null : reason } }),
    isDone: () => isEnded(id),
    onDone: async () => {
      await onChange(t("en", "phone.body.stop.done"));
      // Only now: before that, one that is being saved would be called saved.
      forgetUnsaved();
    },
    failed: t("en", "phone.body.stop.failed"),
    unsure: t("en", "phone.body.stop.unsure"),
    notYet: t("en", "phone.body.stop.notYet"),
  });
  return (
    <Fold title={t("en", "phone.body.stop.open")}>
      <Text>{t("en", "pregnancy.end.about")}</Text>
      <OneChoice
        label={t("en", "pregnancy.end.why")}
        choices={REASONS.map((value) => ({ value, label: t("en", `pregnancy.end.${value}`) }))}
        value={reason}
        stacked
        disabled={busy}
        onChange={(next) => setReason(next ?? null)}
      />
      <Problem text={problem} isUnsure={again !== undefined} />
      <Button look="second" label={t("en", "phone.body.stop.yes")} busy={busy} onPress={yes} />
      {again ? <Button look="quiet" disabled={busy} {...again} /> : null}
    </Fold>
  );
}

function DeleteAll({
  pregnancy,
  onChange,
  reload,
}: {
  pregnancy: Pregnancy;
  onChange: Change;
  reload: Reload;
}) {
  const forgetUnsaved = useForgetUnsaved(pregnancy);
  const { id } = pregnancy;
  return (
    <AskFirst
      open={t("en", "phone.body.delete.open")}
      title={t("en", "phone.body.delete.title")}
      text={t("en", "pregnancy.delete.about")}
      yes={t("en", "phone.body.delete.open")}
      no={t("en", "pregnancy.checkIns.keep")}
      failed={t("en", "pregnancy.deleteFailed")}
      send={() => api.deletePregnancy(id).catch(goneIsFine)}
      isDone={async () => (await api.listPregnancies()).every((one) => one.id !== id)}
      reload={reload}
      onDone={async () => {
        await onChange(t("en", "phone.body.delete.done"));
        // After it, as for an end.
        forgetUnsaved();
      }}
    />
  );
}

/**
 * Only the day it ended, and with `canGoOn` the way back from a mistake. The rest is there for whoever
 * opens it.
 */
function Ended({
  pregnancy,
  canGoOn = false,
  onChange,
  reload,
}: {
  pregnancy: Pregnancy;
  canGoOn?: boolean;
  onChange: Change;
  reload: Reload;
}) {
  const { id, endedAt, endReason } = pregnancy;
  const { dayOf } = useDateInWords();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function goOn() {
    setBusy(true);
    setProblem(null);
    try {
      await api.updatePregnancy(id, { end: null });
      await onChange(t("en", "phone.body.again.done"));
    } catch (err) {
      setProblem(say(whyFailed(err, t("en", "phone.body.stop.failed"))));
    }
    setBusy(false);
  }

  return (
    <Whole>
      <Part title={t("en", "phone.body.stopped", { date: endedAt ? dayOf(endedAt) : "" })}>
        {canGoOn ? (
          <>
            <Button
              look="second"
              label={t("en", "phone.body.again")}
              busy={busy}
              onPress={() => void goOn()}
            />
            <Problem text={problem} />
          </>
        ) : null}
        <Fold title={t("en", "pregnancy.ended.open")}>
          {endReason ? (
            <Text>
              {t("en", "pregnancy.ended.reason", { reason: t("en", `pregnancy.end.${endReason}`) })}
            </Text>
          ) : null}
          <CheckIns pregnancyId={id} isInFold />
          <DeleteAll {...{ pregnancy, onChange, reload }} />
        </Fold>
      </Part>
    </Whole>
  );
}

const styles = StyleSheet.create({
  now: { gap: space.s5 },
  due: { gap: space.s1 },
  left: { gap: space.s3 },
});
