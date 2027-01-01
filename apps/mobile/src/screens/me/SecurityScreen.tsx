import { t, type CopyKey } from "@familia/copy";
import { SecondStepCode, secondStepCodeKind } from "@familia/domain";
import {
  isProblem,
  secondStepProblem,
  type SecondStepSetup,
  type SecondStepStatus,
} from "@familia/sdk";
import { space } from "@familia/tokens";
import { useCallback, useEffect, useState, type ComponentProps, type ReactNode } from "react";
import { AccessibilityInfo, Linking, Share, StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { errand, useErrand } from "../../lib/lock/away";
import { CodeField, useWrongCode } from "../../lib/me/code-field";
import { useDates } from "../../lib/me/dates";
import { useFreshAuth } from "../../lib/me/fresh-auth";
import {
  AskSheet,
  Button,
  Checkbox,
  colors,
  corners,
  Fact,
  Facts,
  Heading,
  Loading,
  LoadFailed,
  Part,
  Problem,
  Said,
  Screen,
  Text,
  useBack,
  Whole,
} from "../../ui";
import { OpeningTheApp } from "../lock/OpeningTheApp";

import { QrCode } from "./QrCode";

// The secret and the recovery codes live only in this screen's memory, and are gone when it
// closes. Never write them down anywhere on the phone.
//
// THE RULE, as on the website: an answer can get lost after the change was made. So this screen
// says how things are only from the API's answer to that very request, or from a status that it
// loaded afterwards. With neither, it says that it does not know, shows no status, and tells
// people to keep everything that may still work. `howItIs` puts a status into words, by
// comparing IDs and never by assuming that a request worked or failed.

/** Codes that this screen got. `before`: the ID of those that worked until then. */
type Made = { kind: "setup" | "codes"; id: string; before: string | null };
type Codes = { setId: string; recoveryCodes: string[]; before: string | null };
/** What we cannot tell: anything at all, how a change went, or if these codes work. */
type Unsure = "page" | "change" | Made;

/** What a status means for someone who has these codes. */
export function howItIs(now: SecondStepStatus, made: Made): CopyKey {
  if (made.kind === "setup") {
    if (!now.on) return "phone.acct.step.setupUnused";
    return now.codeSetId === made.id ? "phone.acct.step.nowOn" : "secondStep.onElsewhere";
  }
  if (!now.on) return "secondStep.codesOff";
  if (now.codeSetId === made.id) return "secondStep.codesChanged";
  return now.codeSetId === made.before ? "secondStep.oldCodesKept" : "secondStep.codesElsewhere";
}

function unsureText(unsure: Exclude<Unsure, "page">): CopyKey {
  if (unsure === "change") return "secondStep.unsure";
  return unsure.kind === "setup" ? "secondStep.unsureSetup" : "secondStep.unsureCodes";
}

/** The buttons that start something. */
type Action = "setUp" | "newCodes" | "turnOff";
/** What became of something: beside its button, or at the top of a page that begins anew. */
type Outcome = { text: CopyKey; at: Action | "top" };

const FEW_CODES = 3;

export function SecurityScreen() {
  const { withFreshAuth, freshAuth } = useFreshAuth();
  // Null while we do not know. Then no status is shown.
  const [status, setStatus] = useState<SecondStepStatus | null>(null);
  const [unsure, setUnsure] = useState<Unsure | null>(null);
  const [setup, setSetup] = useState<SecondStepSetup | null>(null);
  const [newCodes, setNewCodes] = useState<Codes | null>(null);
  const [busy, setBusy] = useState(false);
  const [working, setWorking] = useState<Action | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  /** "Check again" got no answer either. */
  const [stillNone, setStillNone] = useState(false);

  /** How things are now, or null if we cannot tell. */
  const load = useCallback(async () => {
    const now = await api.secondStepStatus().catch(() => null);
    setStatus(now);
    return now;
  }, []);
  const loadPage = useCallback(async () => {
    setUnsure(null);
    setUnsure((await load()) ? null : "page");
  }, [load]);
  useEffect(() => void loadPage(), [loadPage]);

  /**
   * Runs one action. `failed` says how things are after one that got no good answer.
   * `replaced`: the recovery codes are no longer those from before.
   */
  async function act<T>(
    is: Action,
    request: () => Promise<T>,
    done: (result: T) => void,
    failed: (now: SecondStepStatus, replaced: boolean) => CopyKey,
  ) {
    const shown = status;
    let tries = 0;
    setWorking(is);
    setOutcome(null);
    try {
      const made = await withFreshAuth(() => {
        tries += 1;
        return request();
      });
      if (made) done(made.result);
    } catch {
      const now = await load();
      if (!now) setUnsure("change");
      else {
        // After the question for a code, or as the other page, it begins at the top.
        const isAnew = tries > 1 || now.on !== shown?.on;
        setOutcome({
          text: failed(now, now.codeSetId !== shown?.codeSetId),
          at: isAnew ? "top" : is,
        });
      }
    }
    setWorking(null);
  }

  const onSetUp = () =>
    act(
      "setUp",
      () => api.setUpSecondStep(),
      setSetup,
      (now) => (now.on ? "secondStep.changed" : "secondStep.failed"),
    );
  const onNewCodes = () =>
    act(
      "newCodes",
      () => api.newRecoveryCodes(),
      (made) => setNewCodes({ ...made, before: status?.codeSetId ?? null }),
      (now, replaced) => {
        if (!now.on) return "secondStep.changed";
        return replaced ? "secondStep.codesElsewhere" : "secondStep.failed";
      },
    );
  const onTurnOff = () =>
    act(
      "turnOff",
      () => api.turnOffSecondStep(),
      () => {
        setStatus({ on: false, turnedOnAt: null, recoveryCodesLeft: 0, codeSetId: null });
        setOutcome({ text: "phone.acct.step.nowOff", at: "top" });
      },
      (now, replaced) => {
        if (!now.on) return "phone.acct.step.nowOff";
        return replaced ? "secondStep.stillOnNewCodes" : "secondStep.stillOn";
      },
    );

  /** Back to the overview, from a setup or from new codes. */
  function onLeave(why: CopyKey | null, stillUnsure: Unsure | null = null) {
    setSetup(null);
    setNewCodes(null);
    setOutcome(why && { text: why, at: "top" });
    setUnsure(stillUnsure);
    setStillNone(false);
  }

  /** The API said that these codes work now, so there is nothing to ask. */
  function onInUse(made: Made, count: number) {
    const turnedOnAt = made.kind === "setup" ? new Date().toISOString() : status?.turnedOnAt;
    const now = {
      on: true,
      turnedOnAt: turnedOnAt ?? null,
      recoveryCodesLeft: count,
      codeSetId: made.id,
    };
    setStatus(now);
    onLeave(howItIs(now, made));
  }

  async function onCheckAgain() {
    setBusy(true);
    setStillNone(false);
    const now = await load();
    setBusy(false);
    if (now) return onLeave(unsure && typeof unsure === "object" ? howItIs(now, unsure) : null);
    setStillNone(true);
  }

  const view = { load, onInUse, onLeave };
  const { head, content } = ((): { head: Head; content: ReactNode } => {
    const plain: Head = { title: t("en", "me.security") };
    if (freshAuth) return { head: { ...plain, resetOn: "code" }, content: freshAuth };
    if (newCodes) {
      return {
        head: { title: t("en", "secondStep.codesTitle"), resetOn: "codes" },
        content: <ReplaceCodes {...view} codes={newCodes} />,
      };
    }
    if (setup) {
      return {
        head: { title: t("en", "secondStep.setUp"), resetOn: "setup" },
        content: <SetUp {...view} setup={setup} />,
      };
    }
    if (status?.on) {
      return {
        head: { ...plain, resetOn: "on" },
        content: (
          <TurnedOn
            {...{ working, outcome, status, onNewCodes, onTurnOff }}
            onAsk={() => setOutcome(null)}
          />
        ),
      };
    }
    if (status) {
      return {
        head: { ...plain, resetOn: "off" },
        content: <TurnedOff {...{ working, outcome, onSetUp }} />,
      };
    }
    if (!unsure) return { head: plain, content: <Loading /> };
    // Nothing was tried, so there is nothing to be unsure about: only the page is not there.
    if (unsure === "page") {
      const message = t("en", "secondStep.loadFailed");
      return {
        head: plain,
        content: <LoadFailed message={message} onRetry={() => void loadPage()} />,
      };
    }
    return {
      head: { ...plain, resetOn: "unsure" },
      content: (
        <View style={styles.part}>
          <Text>{t("en", unsureText(unsure))}</Text>
          <Button
            label={t("en", "action.checkAgain")}
            busy={busy}
            busyLabel={t("en", "action.checking")}
            onPress={() => void onCheckAgain()}
          />
          <Aloud text={stillNone ? t("en", "action.stillNoAnswer") : null} isOffline />
        </View>
      ),
    };
  })();
  // The lock of this phone asks no server, so it is there without a connection too. Not beside codes
  // that they have to keep, or a question: those pages are about one thing.
  const isAboutOne = freshAuth || newCodes || setup || (unsure && unsure !== "page");
  return (
    <Screen {...head} parts>
      {isAboutOne ? null : (
        <>
          <Became outcome={outcome} at="top" />
          <OpeningTheApp />
        </>
      )}
      {content}
    </Screen>
  );
}

type Head = Pick<ComponentProps<typeof Screen>, "title" | "resetOn">;

type Acts = { working: Action | null; outcome: Outcome | null };

/** What they wanted, and it is so. Only that has a tick. */
const DONE: readonly CopyKey[] = [
  "phone.acct.step.nowOn",
  "phone.acct.step.nowOff",
  "secondStep.codesChanged",
  "secondStep.oldCodesKept",
];
/** A clear no. The rest is something that they should know, such as a change on another device. */
const REFUSED: readonly CopyKey[] = [
  "secondStep.failed",
  "secondStep.stillOn",
  "secondStep.stillOnNewCodes",
  "secondStep.problem.setup_ended",
  "secondStep.codesEnded",
];

/** What became of something, if this is its place. */
const saidAt = (outcome: Outcome | null, at: Outcome["at"]): string | null =>
  outcome?.at === at ? t("en", outcome.text) : null;

function Became({ outcome, at }: { outcome: Outcome | null; at: Outcome["at"] }) {
  const text = saidAt(outcome, at);
  if (!outcome || !text) return null;
  if (DONE.includes(outcome.text)) return <Said text={text} />;
  return <Aloud text={text} isUnsure={!REFUSED.includes(outcome.text)} />;
}

/** A `Problem` that is read aloud once, when it comes. */
function Aloud(props: ComponentProps<typeof Problem>) {
  const { text } = props;
  useEffect(() => {
    if (text) AccessibilityInfo.announceForAccessibility(text);
  }, [text]);
  return <Problem {...props} />;
}

function TurnedOff({ working, outcome, onSetUp }: Acts & { onSetUp: () => Promise<void> }) {
  return (
    <>
      <View style={styles.part}>
        <Heading>{t("en", "phone.acct.step.off")}</Heading>
        <Text>{t("en", "secondStep.intro")}</Text>
        <Text>{t("en", "secondStep.need")}</Text>
      </View>
      <Part title={t("en", "secondStep.lossTitle")}>
        <Text>{t("en", "secondStep.loss")}</Text>
        <Text>{t("en", "secondStep.othersOut")}</Text>
        <Text>{t("en", "secondStep.undoNote")}</Text>
      </Part>
      <View style={styles.part}>
        <Became outcome={outcome} at="setUp" />
        <Button
          label={t("en", "secondStep.setUp")}
          busy={working === "setUp"}
          onPress={() => void onSetUp()}
        />
      </View>
    </>
  );
}

function TurnedOn({
  status,
  working,
  outcome,
  onAsk,
  onNewCodes,
  onTurnOff,
}: Acts & {
  status: SecondStepStatus;
  /** They look at the question again, so what was wrong the last time goes away. */
  onAsk: () => void;
  onNewCodes: () => Promise<void>;
  onTurnOff: () => Promise<void>;
}) {
  const [asking, setAsking] = useState(false);
  const { day } = useDates();
  const { turnedOnAt, recoveryCodesLeft } = status;
  const notTurnedOff = saidAt(outcome, "turnOff");
  return (
    <>
      <View style={styles.status}>
        <Heading>{t("en", "phone.acct.step.on")}</Heading>
        {turnedOnAt ? (
          <Text emphasis="secondary">
            {t("en", "phone.acct.step.since", { date: day(turnedOnAt) })}
          </Text>
        ) : null}
      </View>
      <View style={styles.part}>
        <Facts>
          <Fact
            name={t("en", "phone.acct.step.codesLeft")}
            value={t("en", "phone.acct.step.codesLeft.value", { count: recoveryCodesLeft })}
            about={recoveryCodesLeft <= FEW_CODES ? t("en", "secondStep.fewCodes") : null}
          />
        </Facts>
        <Became outcome={outcome} at="newCodes" />
        <Button
          look="second"
          label={t("en", "secondStep.newCodes")}
          busy={working === "newCodes"}
          disabled={working !== null}
          onPress={() => void onNewCodes()}
        />
      </View>
      <View style={styles.turnOff}>
        <Text emphasis="secondary">{t("en", "secondStep.newPhone")}</Text>
        {/* It is read aloud from here, once, and stays when the question is closed. */}
        <Became outcome={outcome} at="turnOff" />
        <Button
          look="quiet"
          label={t("en", "secondStep.turnOff")}
          busy={working === "turnOff"}
          disabled={working !== null}
          onPress={() => {
            onAsk();
            setAsking(true);
          }}
        />
      </View>
      <AskSheet
        isOpen={asking}
        title={t("en", "phone.acct.step.turnOff.title")}
        text={t("en", "secondStep.turnOffConfirm")}
        yes={t("en", "secondStep.turnOffYes")}
        no={t("en", "secondStep.keepOn")}
        // They can set it up again.
        look="main"
        // It stays while it works and if it failed. It goes away with this page: when the step is
        // off, when nobody knows, or when a code is asked for first.
        busy={working === "turnOff"}
        problem={notTurnedOff}
        onYes={() => void onTurnOff()}
        onNo={() => setAsking(false)}
      />
    </>
  );
}

type ViewProps = {
  load: () => Promise<SecondStepStatus | null>;
  onInUse: (made: Made, count: number) => void;
  onLeave: (why: CopyKey | null, unsure?: Unsure) => void;
};

/** Leaves after asking how things are: another device, or a lost answer, may have changed them. */
async function leaveWith(made: Made, { load, onLeave }: ViewProps): Promise<void> {
  const now = await load();
  if (now) onLeave(howItIs(now, made));
  else onLeave(null, made);
}

/** In groups of four, which are easier to copy. Apps ignore the spaces. */
export const inFours = (key: string): string =>
  Array.from({ length: Math.ceil(key.length / 4) }, (_, at) =>
    key.slice(at * 4, (at + 1) * 4),
  ).join(" ");

/** The step turns on with the code from the app, which comes last. */
function SetUp({ setup, ...view }: ViewProps & { setup: SecondStepSetup }) {
  const made: Made = { kind: "setup", id: setup.setupId, before: null };
  const [saved, setSaved] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<CopyKey | null>(null);
  const [notOpened, setNotOpened] = useState(false);
  const entered = SecondStepCode.safeParse(code);
  const wrongCode = error === "secondStep.problem.wrong_code" ? t("en", error) : null;
  useWrongCode(wrongCode);
  // The codes are nowhere else, and the code comes from another app.
  useErrand(true);
  const isAppCode = entered.success && secondStepCodeKind(entered.data) !== "recovery";

  function onCancel() {
    setBusy(true);
    void leaveWith(made, view);
  }
  // Back cancels the setup, as Cancel does.
  useBack(() => {
    if (!busy) onCancel();
    return true;
  }, true);

  async function onOpenApp() {
    try {
      await Linking.openURL(setup.uri);
    } catch {
      setNotOpened(true);
    }
  }

  async function onConfirm() {
    if (busy || !saved || !isAppCode) return;
    setBusy(true);
    setError(null);
    try {
      await api.confirmSecondStep({ setupId: setup.setupId, code });
      return view.onInUse(made, setup.recoveryCodes.length);
    } catch (err) {
      const problem = await secondStepProblem(err, code);
      setCode("");
      if (problem === "wrong_code") setError("secondStep.problem.wrong_code");
      else {
        const now = await view.load();
        if (now?.on) return view.onLeave(howItIs(now, made));
        if (now && problem === "setup_ended") return view.onLeave("secondStep.problem.setup_ended");
        setError(now ? "secondStep.stillOff" : "secondStep.noAnswer");
      }
    }
    setBusy(false);
  }

  return (
    <>
      {error === "secondStep.noAnswer" ? null : <Text>{t("en", "secondStep.nothingYet")}</Text>}
      <Part title={t("en", "secondStep.scanTitle")}>
        <Text>{t("en", "secondStep.scan")}</Text>
        <Button
          look="second"
          role="link"
          label={t("en", "secondStep.openApp")}
          onPress={() => void onOpenApp()}
        />
        <Problem text={notOpened ? t("en", "phone.key.notOpened") : null} />
        <QrCode text={setup.uri} label={t("en", "secondStep.qrLabel")} />
        <Text>{t("en", "secondStep.typeKey")}</Text>
        <Facts>
          <Fact
            copies
            name={t("en", "phone.acct.step.key")}
            value={inFours(setup.secret)}
            about={t("en", "phone.key.press")}
          />
        </Facts>
      </Part>
      <Part title={t("en", "secondStep.saveTitle")}>
        <SaveCodes codes={setup.recoveryCodes} saved={saved} onSaved={setSaved} />
      </Part>
      <View style={styles.last}>
        {/* The code is good for a few seconds. So while they type it, "Turn on" stays in sight, with
          what is wrong or still missing. Cancel is not a part of that: it would need the room. */}
        <Whole>
          <Part title={t("en", "secondStep.codeTitle")}>
            <CodeField
              onlyDigits
              label={t("en", "secondStep.codeLabel")}
              value={code}
              onChange={(text) => {
                // It stays as it was sent.
                if (busy) return;
                setCode(text);
                // It was about the code before. That nobody knows how it is stays true.
                if (error !== "secondStep.noAnswer") setError(null);
              }}
              onReturn={() => void onConfirm()}
              problem={wrongCode}
            />
            {saved ? null : (
              <Text variant="bodySmall" emphasis="secondary">
                {t("en", "secondStep.saveFirst")}
              </Text>
            )}
            <Aloud
              text={error && !wrongCode ? t("en", error) : null}
              isUnsure={error === "secondStep.noAnswer"}
            />
            <Button
              label={t("en", "secondStep.turnOn")}
              busy={busy}
              disabled={!saved || !isAppCode}
              onPress={() => void onConfirm()}
            />
          </Part>
        </Whole>
        <Button look="quiet" label={t("en", "action.cancel")} disabled={busy} onPress={onCancel} />
      </View>
    </>
  );
}

/** The old codes work until the person has saved these and says so. */
function ReplaceCodes({ codes, ...view }: ViewProps & { codes: Codes }) {
  const { setId, recoveryCodes, before } = codes;
  const made: Made = { kind: "codes", id: setId, before };
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<CopyKey | null>(null);
  // They leave to write these down, and they are nowhere else.
  useErrand(true);

  function onKeep() {
    setBusy(true);
    void leaveWith(made, view);
  }
  useBack(() => {
    if (!busy) onKeep();
    return true;
  }, true);

  async function onUse() {
    setBusy(true);
    setError(null);
    try {
      await api.useRecoveryCodes(setId);
      return view.onInUse(made, recoveryCodes.length);
    } catch (err) {
      const ended = await isProblem(err, "codes_ended");
      const now = await view.load();
      if (now && now.codeSetId !== before) return view.onLeave(howItIs(now, made));
      if (now && ended) return view.onLeave("secondStep.codesEnded");
      setError(now ? "secondStep.codesNotChanged" : "secondStep.noAnswerCodes");
    }
    setBusy(false);
  }

  return (
    <View style={styles.part}>
      {error === "secondStep.noAnswerCodes" ? null : (
        <Text>{t("en", "secondStep.oldCodesWork")}</Text>
      )}
      <SaveCodes codes={recoveryCodes} saved={saved} onSaved={setSaved} />
      <Aloud text={error && t("en", error)} isUnsure={error === "secondStep.noAnswerCodes"} />
      <Button
        label={t("en", "secondStep.useCodes")}
        busy={busy}
        disabled={!saved}
        onPress={() => void onUse()}
      />
      <Button
        look="second"
        label={t("en", "secondStep.keepOldCodes")}
        disabled={busy}
        onPress={onKeep}
      />
    </View>
  );
}

function SaveCodes({
  codes,
  saved,
  onSaved,
}: {
  codes: string[];
  saved: boolean;
  onSaved: (saved: boolean) => void;
}) {
  // In the text, to tell it from an earlier one.
  const [madeAt] = useState(() => new Date().toISOString());
  const { moment } = useDates();
  const [problem, setProblem] = useState<string | null>(null);
  async function onShare() {
    setProblem(null);
    const message = t("en", "secondStep.file", { date: moment(madeAt), codes: codes.join("\n") });
    try {
      await errand(() => Share.share({ message }));
    } catch {
      setProblem(t("en", "phone.card.shareFailed"));
    }
  }
  return (
    <>
      <Text>{t("en", "secondStep.codesIntro")}</Text>
      <View style={styles.codes}>
        <Text selectable variant="value">
          {codes.join("\n")}
        </Text>
      </View>
      <Button look="second" label={t("en", "phone.codes.share")} onPress={() => void onShare()} />
      <Text variant="bodySmall" emphasis="secondary">
        {t("en", "phone.codes.shareMeans")}
      </Text>
      <Problem text={problem} />
      <Checkbox
        label={t("en", "secondStep.savedThese")}
        accessibilityLabel={`${t("en", "secondStep.saveTitle")}: ${t("en", "secondStep.savedThese")}`}
        isOn={saved}
        onChange={onSaved}
      />
    </>
  );
}

const styles = StyleSheet.create({
  part: { gap: space.s4 },
  status: { gap: space.s1 },
  last: { gap: space.s3 },
  turnOff: { gap: space.s2 },
  codes: { padding: space.s4, borderRadius: corners.answer, backgroundColor: colors.soft },
});
