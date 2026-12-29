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
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { useDrafts } from "../../lib/drafts";
import { whyFailed } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import {
  Button,
  Card,
  Fold,
  Lead,
  OneChoice,
  Part,
  Problem,
  Rows,
  Screen,
  Switch,
  Text,
  useLoad,
  WhenLoaded,
} from "../../ui";
import { AskFirst } from "../cycle/parts/AskFirst";
import { goneIsFine, useAsk } from "../cycle/parts/use-ask";
import { useOnceSaved } from "../cycle/parts/use-once-saved";
import { say, usePage } from "../cycle/parts/use-page";

import { CheckIns } from "./CheckIns";
import { DateForm } from "./DateForm";
import { checkInDraft, dateDraft, useForgetUnsaved } from "./drafts";
import { CommonlyOffered, IfSomethingWorriesYou, WarningSigns } from "./Information";
import { WeekLine } from "./WeekLine";
import { progressInWords, useDateInWords } from "./words";

/** What the parts of the screen do once something has changed: all of it again, and a word. */
type Change = (said: string) => Promise<void>;
type Reload = () => Promise<void>;

/** The person follows a pregnancy here, and nobody else can see it. */
export function PregnancyScreen() {
  const all = useLoad(() => api.listPregnancies(), t("en", "pregnancy.loadFailed"));
  const page = usePage();
  const onChange: Change = async (text) => {
    await all.reload();
    page.turn(text);
  };
  return (
    <Screen key={page.key} intro={t("en", "pregnancy.private")} parts>
      {page.said ? <Text strong>{page.said}</Text> : null}
      <WhenLoaded of={all}>
        {(list) => <All all={list} onChange={onChange} reload={all.reload} />}
      </WhenLoaded>
    </Screen>
  );
}

function All({ all, onChange, reload }: { all: Pregnancy[]; onChange: Change; reload: Reload }) {
  const current = all.find(({ endedAt }) => !endedAt);
  const ended = all.filter(({ endedAt }) => endedAt);
  const last = ended[0]?.endReason;
  return (
    <>
      {current ? (
        <Current key={current.id} pregnancy={current} onChange={onChange} reload={reload} />
      ) : null}
      {ended.map((one) => (
        <Ended key={one.id} pregnancy={one} canGoOn={!current} {...{ onChange, reload }} />
      ))}
      {!current && ended.length > 0 ? (
        <WarningSigns closed isOver={last === "birth" || last === "loss"} />
      ) : null}
      {current ? null : <Start onChange={onChange} />}
    </>
  );
}

function Start({ onChange }: { onChange: Change }) {
  return (
    <>
      <Part title={t("en", "pregnancy.start.title")}>
        <Text>{t("en", "pregnancy.start.about")}</Text>
        <DateForm
          submit={t("en", "pregnancy.start.button")}
          onSave={async (dates) => {
            try {
              await api.startPregnancy(dates);
            } catch (err) {
              if (!isConflict(err)) throw err;
              return t("en", "pregnancy.start.taken");
            }
            return t("en", "state.saved");
          }}
          onSaved={(said) => void onChange(said)}
        />
      </Part>
      <IfSomethingWorriesYou />
    </>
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
  if (!progress) return <Text>{t("en", "pregnancy.due.passed", { date })}</Text>;
  const { weeks, trimester } = progress;
  const inPart = t("en", `pregnancy.trimester.${trimester}`);
  const exactly = progressInWords(progress);
  return (
    <>
      <Lead
        above={t("en", "pregnancy.now")}
        // Before the first whole week there is no number yet.
        number={weeks === 0 ? exactly : t("en", "phone.body.week", { week: weeks })}
        below={weeks === 0 ? inPart : `${exactly}. ${inPart}`}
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
  const { id, basis, basisDate, dueDate } = pregnancy;
  const progress = progressToday(dueDate);
  const hasDateDraft = useDrafts().all.has(dateDraft(id));
  return (
    <>
      <View style={styles.now}>
        <Now {...{ dueDate, progress }} />
        <Button label={t("en", "pregnancy.checkIn.title")} onPress={() => go.to("WeeksCheckIn")} />
        <LeftCheckIn pregnancyId={id} />
      </View>
      <WarningSigns />
      <IfSomethingWorriesYou />
      <CommonlyOffered progress={progress} />

      <Part title={t("en", "pregnancy.checkIns")}>
        <CheckIns pregnancyId={id} />
      </Part>

      <Part title={t("en", "pregnancy.settings")}>
        <HomeSwitch pregnancy={pregnancy} reload={reload} />
        <Rows>
          <Fold title={t("en", "pregnancy.date.change")} mustOpen={hasDateDraft} holds={["date"]}>
            <DateForm
              before={{ id, basis, date: basisDate }}
              submit={t("en", "pregnancy.date.save")}
              onSave={async (dates) => {
                await api.updatePregnancy(id, { dates });
                return t("en", "pregnancy.date.saved");
              }}
              onSaved={(said) => void onChange(said)}
            />
          </Fold>
          <End pregnancy={pregnancy} onChange={onChange} />
        </Rows>
        <DeleteAll {...{ pregnancy, onChange, reload }} />
      </Part>
    </>
  );
}

/** A check-in that they left before it was saved: that it isn't yet, and then how it ended. */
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
    say(problem?.message ?? t("en", "checkin.saved"));
  });

  // Also one that they sent again as it was: nothing was typed then.
  if (values === undefined && !tried) {
    return isSaved ? <Text strong>{t("en", "checkin.saved")}</Text> : null;
  }
  return (
    <Card style={styles.card}>
      <Text strong>{t("en", "cycle.day.unsaved")}</Text>
      <Problem text={problem?.message ?? null} />
      <Button
        look="second"
        label={t("en", "left.checkIn.page")}
        onPress={() => go.to("WeeksCheckIn")}
      />
    </Card>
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

/** In place and not in a sheet: this can be taken back, with "Go on with it". */
function End({ pregnancy: { id, ...rest }, onChange }: { pregnancy: Pregnancy; onChange: Change }) {
  const forgetUnsaved = useForgetUnsaved({ id, ...rest });
  const [reason, setReason] = useState<(typeof REASONS)[number]>("none");
  const { busy, problem, again, yes } = useAsk({
    send: () => api.updatePregnancy(id, { end: { reason: reason === "none" ? null : reason } }),
    isDone: () => isEnded(id),
    onDone: async () => {
      await onChange(t("en", "pregnancy.end.done"));
      // Only now: before that, one that is being saved would be called saved.
      forgetUnsaved();
    },
    failed: t("en", "pregnancy.end.failed"),
    unsure: t("en", "phone.body.end.unsure"),
    notYet: t("en", "phone.body.end.notYet"),
  });
  return (
    <Fold title={t("en", "pregnancy.end.open")}>
      <Text>{t("en", "pregnancy.end.about")}</Text>
      <OneChoice
        label={t("en", "pregnancy.end.why")}
        choices={REASONS.map((value) => ({ value, label: t("en", `pregnancy.end.${value}`) }))}
        value={reason}
        needed
        stacked
        disabled={busy}
        onChange={(next) => next && setReason(next)}
      />
      <Problem text={problem} />
      <Button look="second" label={t("en", "pregnancy.end.yes")} busy={busy} onPress={yes} />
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
      look="quiet"
      open={t("en", "pregnancy.delete.open")}
      title={t("en", "pregnancy.delete.title")}
      text={t("en", "pregnancy.delete.about")}
      yes={t("en", "pregnancy.delete.yes")}
      no={t("en", "pregnancy.checkIns.keep")}
      failed={t("en", "pregnancy.deleteFailed")}
      send={() => api.deletePregnancy(id).catch(goneIsFine)}
      isDone={async () => (await api.listPregnancies()).every((one) => one.id !== id)}
      reload={reload}
      onDone={async () => {
        await onChange(t("en", "pregnancy.delete.done"));
        // After it, as for an end.
        forgetUnsaved();
      }}
    />
  );
}

/** Only the day it ended. The rest is there for whoever opens it. */
function Ended({
  pregnancy,
  canGoOn,
  onChange,
  reload,
}: {
  pregnancy: Pregnancy;
  canGoOn: boolean;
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
      await onChange(t("en", "pregnancy.ended.goesOn"));
    } catch (err) {
      setProblem(say(whyFailed(err, t("en", "pregnancy.ended.goOnFailed"))));
    }
    setBusy(false);
  }

  return (
    <Part title={t("en", "pregnancy.ended", { date: endedAt ? dayOf(endedAt) : "" })}>
      <Fold title={t("en", "pregnancy.ended.open")}>
        {endReason ? (
          <Text>
            {t("en", "pregnancy.ended.reason", { reason: t("en", `pregnancy.end.${endReason}`) })}
          </Text>
        ) : null}
        <CheckIns pregnancyId={id} />
        {canGoOn ? (
          <Button
            look="second"
            label={t("en", "pregnancy.ended.goOn")}
            busy={busy}
            onPress={() => void goOn()}
          />
        ) : null}
        <Problem text={problem} />
        <DeleteAll {...{ pregnancy, onChange, reload }} />
      </Fold>
    </Part>
  );
}

const styles = StyleSheet.create({
  now: { gap: space.s5 },
  due: { gap: space.s1 },
  card: { gap: space.s3 },
});
