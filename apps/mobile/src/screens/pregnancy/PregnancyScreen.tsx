import { t } from "@familia/copy";
import { calendarDay, PregnancyEndReason, progressOn, type Pregnancy } from "@familia/domain";
import { isConflict, isNotFound } from "@familia/sdk";
import { space } from "@familia/tokens";
import { useState } from "react";
import { StyleSheet } from "react-native";

import { api } from "../../lib/api";
import { useDrafts } from "../../lib/drafts";
import { whyFailed } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import {
  Button,
  Card,
  Heading,
  OneChoice,
  Problem,
  Screen,
  Text,
  useLoad,
  WhenLoaded,
} from "../../ui";
import { AskFirst } from "../cycle/parts/AskFirst";
import { Switch } from "../cycle/parts/Switch";
import { useOnceSaved } from "../cycle/parts/use-once-saved";
import { say, usePage } from "../cycle/parts/use-page";

import { CheckIns } from "./CheckIns";
import { DateForm } from "./DateForm";
import { checkInDraft, useForgetUnsaved } from "./drafts";
import { Fold } from "./Fold";
import { CommonlyOffered, IfSomethingWorriesYou, WarningSigns } from "./Information";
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
    <Screen key={page.key} intro={t("en", "pregnancy.private")}>
      {page.said ? <Text>{page.said}</Text> : null}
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
        <Ended key={one.id} pregnancy={one} canGoOn={!current} onChange={onChange} />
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
      <Card style={styles.card}>
        <Heading>{t("en", "pregnancy.start.title")}</Heading>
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
      </Card>
      <IfSomethingWorriesYou />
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
  const { day } = useDateInWords();
  const { id, basis, basisDate, dueDate } = pregnancy;
  const progress = progressOn(dueDate, calendarDay(new Date()));
  const date = day(dueDate);
  return (
    <>
      <Card style={styles.card}>
        <Heading>{t("en", "pregnancy.now")}</Heading>
        {progress ? (
          <>
            <Text variant="h1">{progressInWords(progress)}</Text>
            <Text>{t("en", `pregnancy.trimester.${progress.trimester}`)}</Text>
            <Text style={styles.strong}>{t("en", "pregnancy.due", { date })}</Text>
            <Text variant="bodySmall" emphasis="secondary">
              {t("en", "pregnancy.due.estimate")}
            </Text>
          </>
        ) : (
          <Text>{t("en", "pregnancy.due.passed", { date })}</Text>
        )}
        <Button label={t("en", "pregnancy.checkIn.open")} onPress={() => go.to("WeeksCheckIn")} />
      </Card>
      <LeftCheckIn pregnancyId={id} />
      <IfSomethingWorriesYou />
      <WarningSigns />
      <CommonlyOffered progress={progress} />

      <Heading>{t("en", "pregnancy.checkIns")}</Heading>
      <CheckIns pregnancyId={id} />

      <Heading>{t("en", "pregnancy.settings")}</Heading>
      <Card style={styles.card}>
        <HomeSwitch pregnancy={pregnancy} reload={reload} />
        <Fold title={t("en", "pregnancy.date.change")}>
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
        <DeleteAll pregnancy={pregnancy} onChange={onChange} />
      </Card>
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
    return isSaved ? <Text>{t("en", "checkin.saved")}</Text> : null;
  }
  return (
    <Card style={styles.card}>
      <Text style={styles.strong}>{t("en", "cycle.day.unsaved")}</Text>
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
    <>
      <Switch
        label={t("en", "pregnancy.home.switch")}
        about={t("en", "pregnancy.home.about")}
        isOn={showOnHome}
        busy={busy}
        onChange={(isOn) => void onSwitch(isOn)}
      />
      <Problem text={problem} />
    </>
  );
}

const REASONS = [...PregnancyEndReason.options, "none"] as const;

function End({ pregnancy, onChange }: { pregnancy: Pregnancy; onChange: Change }) {
  const forgetUnsaved = useForgetUnsaved(pregnancy);
  const [reason, setReason] = useState<(typeof REASONS)[number]>("none");
  return (
    <AskFirst
      open={t("en", "pregnancy.end.open")}
      title={t("en", "pregnancy.end.title")}
      yes={t("en", "pregnancy.end.yes")}
      no={t("en", "pregnancy.end.no")}
      failed={t("en", "pregnancy.end.failed")}
      onYes={async () => {
        await api.updatePregnancy(pregnancy.id, {
          end: { reason: reason === "none" ? null : reason },
        });
        await onChange(t("en", "pregnancy.end.done"));
        // Only now: before that, one that is being saved would be called saved.
        forgetUnsaved();
      }}
    >
      <Text>{t("en", "pregnancy.end.about")}</Text>
      <OneChoice
        label={t("en", "pregnancy.end.why")}
        choices={REASONS.map((value) => ({ value, label: t("en", `pregnancy.end.${value}`) }))}
        value={reason}
        needed
        onChange={(next) => next && setReason(next)}
      />
    </AskFirst>
  );
}

function DeleteAll({ pregnancy, onChange }: { pregnancy: Pregnancy; onChange: Change }) {
  const forgetUnsaved = useForgetUnsaved(pregnancy);
  return (
    <AskFirst
      open={t("en", "pregnancy.delete.open")}
      title={t("en", "pregnancy.delete.title")}
      yes={t("en", "pregnancy.delete.yes")}
      no={t("en", "pregnancy.checkIns.keep")}
      failed={t("en", "pregnancy.deleteFailed")}
      onYes={async () => {
        try {
          await api.deletePregnancy(pregnancy.id);
        } catch (err) {
          // Gone already is what they asked for.
          if (!isNotFound(err)) throw err;
        }
        await onChange(t("en", "pregnancy.delete.done"));
        // After it, as for an end.
        forgetUnsaved();
      }}
    >
      <Text>{t("en", "pregnancy.delete.about")}</Text>
    </AskFirst>
  );
}

/** Only the day it ended. The rest is there for whoever opens it. */
function Ended({
  pregnancy,
  canGoOn,
  onChange,
}: {
  pregnancy: Pregnancy;
  canGoOn: boolean;
  onChange: Change;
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
    <Card style={styles.card}>
      <Heading>{t("en", "pregnancy.ended", { date: endedAt ? dayOf(endedAt) : "" })}</Heading>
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
        <DeleteAll pregnancy={pregnancy} onChange={onChange} />
      </Fold>
    </Card>
  );
}

const styles = StyleSheet.create({ card: { gap: space.s4 }, strong: { fontWeight: "600" } });
