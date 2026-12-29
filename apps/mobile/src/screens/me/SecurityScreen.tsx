import { t, type CopyKey } from "@familia/copy";
import { SecondStepCode, secondStepCodeKind } from "@familia/domain";
import {
  isProblem,
  secondStepProblem,
  type SecondStepSetup,
  type SecondStepStatus,
} from "@familia/sdk";
import { Card, Text } from "@familia/ui-mobile";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { AccessibilityInfo, Linking, Share, View } from "react-native";

import { api } from "../../lib/api";
import { useDates } from "../../lib/me/dates";
import { useFreshAuth } from "../../lib/me/fresh-auth";
import {
  Button,
  Heading,
  Loading,
  ManyChoices,
  Problem,
  Screen,
  TextField,
  useBack,
} from "../../ui";

import { Said, styles } from "./parts";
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
    if (!now.on) return "secondStep.setupUnused";
    return now.codeSetId === made.id ? "secondStep.nowOn" : "secondStep.onElsewhere";
  }
  if (!now.on) return "secondStep.codesOff";
  if (now.codeSetId === made.id) return "secondStep.codesChanged";
  return now.codeSetId === made.before ? "secondStep.oldCodesKept" : "secondStep.codesElsewhere";
}

function unsureText(unsure: Unsure): CopyKey {
  if (unsure === "page") return "secondStep.loadFailed";
  if (unsure === "change") return "secondStep.unsure";
  return unsure.kind === "setup" ? "secondStep.unsureSetup" : "secondStep.unsureCodes";
}

const FEW_CODES = 3;

export function SecurityScreen() {
  const { withFreshAuth, freshAuth } = useFreshAuth();
  // Null while we do not know. Then no status is shown.
  const [status, setStatus] = useState<SecondStepStatus | null>(null);
  const [unsure, setUnsure] = useState<Unsure | null>(null);
  const [setup, setSetup] = useState<SecondStepSetup | null>(null);
  const [newCodes, setNewCodes] = useState<Codes | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<CopyKey | null>(null);
  /** "Check again" got no answer either. */
  const [stillNone, setStillNone] = useState(false);

  /** How things are now, or null if we cannot tell. */
  const load = useCallback(async () => {
    const now = await api.secondStepStatus().catch(() => null);
    setStatus(now);
    return now;
  }, []);
  useEffect(() => {
    void load().then((now) => setUnsure(now ? null : "page"));
  }, [load]);

  /**
   * Runs one action. `failed` says how things are after one that got no good answer.
   * `replaced`: the recovery codes are no longer those from before.
   */
  async function act(
    action: () => Promise<void>,
    failed: (now: SecondStepStatus, replaced: boolean) => CopyKey,
  ) {
    const shown = status;
    setBusy(true);
    setMessage(null);
    try {
      await action();
    } catch {
      const now = await load();
      if (!now) setUnsure("change");
      else setMessage(failed(now, now.codeSetId !== shown?.codeSetId));
    }
    setBusy(false);
  }

  const onSetUp = () =>
    act(
      async () => {
        const made = await withFreshAuth(() => api.setUpSecondStep());
        if (made) setSetup(made.result);
      },
      (now) => (now.on ? "secondStep.changed" : "secondStep.failed"),
    );
  const onNewCodes = () =>
    act(
      async () => {
        const made = await withFreshAuth(() => api.newRecoveryCodes());
        if (made) setNewCodes({ ...made.result, before: status?.codeSetId ?? null });
      },
      (now, replaced) => {
        if (!now.on) return "secondStep.changed";
        return replaced ? "secondStep.codesElsewhere" : "secondStep.failed";
      },
    );
  const onTurnOff = () =>
    act(
      async () => {
        if (!(await withFreshAuth(() => api.turnOffSecondStep()))) return;
        setStatus({ on: false, turnedOnAt: null, recoveryCodesLeft: 0, codeSetId: null });
        setMessage("secondStep.nowOff");
      },
      (now, replaced) => {
        if (!now.on) return "secondStep.nowOff";
        return replaced ? "secondStep.stillOnNewCodes" : "secondStep.stillOn";
      },
    );

  /** Back to the overview, from a setup or from new codes. */
  function onLeave(why: CopyKey | null, stillUnsure: Unsure | null = null) {
    setSetup(null);
    setNewCodes(null);
    setMessage(why);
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
  let content: ReactNode = <Loading />;
  if (freshAuth) {
    content = freshAuth;
  } else if (newCodes) {
    content = <ReplaceCodes {...view} codes={newCodes} />;
  } else if (setup) {
    content = <SetUp {...view} setup={setup} />;
  } else if (status?.on) {
    content = (
      <TurnedOn status={status} busy={busy} onNewCodes={onNewCodes} onTurnOff={onTurnOff} />
    );
  } else if (status) {
    content = <TurnedOff busy={busy} onSetUp={onSetUp} />;
  } else if (unsure) {
    content = (
      <Card style={styles.gap}>
        <Problem text={t("en", unsureText(unsure))} />
        <Button
          label={t("en", "action.checkAgain")}
          busy={busy}
          busyLabel={t("en", "action.checking")}
          onPress={() => void onCheckAgain()}
        />
        <Said text={stillNone ? t("en", "action.stillNoAnswer") : null} />
      </Card>
    );
  }
  return (
    <Screen title={t("en", "secondStep.title")} intro={t("en", "secondStep.intro")}>
      <Said text={message && t("en", message)} />
      {content}
    </Screen>
  );
}

function TurnedOff({ busy, onSetUp }: { busy: boolean; onSetUp: () => Promise<void> }) {
  return (
    <Card style={styles.gap}>
      <Text style={styles.strong}>{t("en", "secondStep.off")}</Text>
      <Text>{t("en", "secondStep.need")}</Text>
      <Heading level={3}>{t("en", "secondStep.lossTitle")}</Heading>
      <Text>{t("en", "secondStep.loss")}</Text>
      <Text>{t("en", "secondStep.othersOut")}</Text>
      <Text>{t("en", "secondStep.undoNote")}</Text>
      <Button label={t("en", "secondStep.setUp")} busy={busy} onPress={() => void onSetUp()} />
    </Card>
  );
}

function TurnedOn({
  status,
  busy,
  onNewCodes,
  onTurnOff,
}: {
  status: SecondStepStatus;
  busy: boolean;
  onNewCodes: () => Promise<void>;
  onTurnOff: () => Promise<void>;
}) {
  const [asking, setAsking] = useState(false);
  const { day } = useDates();
  return (
    <Card style={styles.gap}>
      <Text style={styles.strong}>
        {status.turnedOnAt
          ? t("en", "secondStep.on", { date: day(status.turnedOnAt) })
          : t("en", "secondStep.onNoDate")}
      </Text>
      <Text>{t("en", "secondStep.codesLeft", { count: status.recoveryCodesLeft })}</Text>
      {status.recoveryCodesLeft <= FEW_CODES ? <Text>{t("en", "secondStep.fewCodes")}</Text> : null}
      <Text>{t("en", "secondStep.newPhone")}</Text>
      <Button
        look="second"
        label={t("en", "secondStep.newCodes")}
        disabled={busy}
        onPress={() => void onNewCodes()}
      />
      {asking ? (
        <View style={styles.apart}>
          <Text style={styles.strong}>{t("en", "secondStep.turnOffConfirm")}</Text>
          <View style={styles.buttons}>
            <Button
              label={t("en", "secondStep.turnOffYes")}
              busy={busy}
              onPress={() => void onTurnOff()}
            />
            <Button
              look="second"
              label={t("en", "secondStep.keepOn")}
              disabled={busy}
              onPress={() => setAsking(false)}
            />
          </View>
        </View>
      ) : (
        <Button
          look="second"
          label={t("en", "secondStep.turnOff")}
          disabled={busy}
          onPress={() => {
            setAsking(true);
            AccessibilityInfo.announceForAccessibility(t("en", "secondStep.turnOffConfirm"));
          }}
        />
      )}
    </Card>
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
  const isAppCode = entered.success && secondStepCodeKind(entered.data) !== "recovery";

  function onCancel() {
    setBusy(true);
    void leaveWith(made, view);
  }
  // The Back button of Android cancels the setup, as Cancel does.
  useBack(() => {
    if (!busy) onCancel();
    return true;
  });

  async function onOpenApp() {
    try {
      await Linking.openURL(setup.uri);
    } catch {
      setNotOpened(true);
    }
  }

  async function onConfirm() {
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
    <Card style={{ gap: 16 }}>
      {error === "secondStep.noAnswer" ? null : <Text>{t("en", "secondStep.nothingYet")}</Text>}
      <Heading>{t("en", "secondStep.scanTitle")}</Heading>
      <Text>{t("en", "secondStep.scan")}</Text>
      <Button
        look="second"
        role="link"
        label={t("en", "secondStep.openApp")}
        onPress={() => void onOpenApp()}
      />
      <Problem text={notOpened ? t("en", "phone.key.notOpened") : null} />
      <Text>{t("en", "secondStep.typeKey")}</Text>
      <Text selectable style={styles.strong}>
        {inFours(setup.secret)}
      </Text>
      <Text variant="bodySmall">{t("en", "phone.key.press")}</Text>
      <QrCode text={setup.uri} label={t("en", "secondStep.qrLabel")} />
      <Heading>{t("en", "secondStep.saveTitle")}</Heading>
      <SaveCodes codes={setup.recoveryCodes} saved={saved} onSaved={setSaved} />
      <Heading>{t("en", "secondStep.codeTitle")}</Heading>
      <TextField
        label={t("en", "secondStep.codeLabel")}
        value={code}
        onChange={setCode}
        inputMode="numeric"
        autoComplete="one-time-code"
        disabled={busy}
      />
      {saved ? null : <Text variant="bodySmall">{t("en", "secondStep.saveFirst")}</Text>}
      <Problem text={error && t("en", error)} />
      <Button
        label={t("en", "secondStep.turnOn")}
        busy={busy}
        disabled={!saved || !isAppCode}
        onPress={() => void onConfirm()}
      />
      <Button look="quiet" label={t("en", "action.cancel")} disabled={busy} onPress={onCancel} />
    </Card>
  );
}

/** The old codes work until the person has saved these and says so. */
function ReplaceCodes({ codes, ...view }: ViewProps & { codes: Codes }) {
  const { setId, recoveryCodes, before } = codes;
  const made: Made = { kind: "codes", id: setId, before };
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<CopyKey | null>(null);

  function onKeep() {
    setBusy(true);
    void leaveWith(made, view);
  }
  useBack(() => {
    if (!busy) onKeep();
    return true;
  });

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
    <Card style={{ gap: 16 }}>
      <Heading>{t("en", "secondStep.codesTitle")}</Heading>
      {error === "secondStep.noAnswerCodes" ? null : (
        <Text>{t("en", "secondStep.oldCodesWork")}</Text>
      )}
      <SaveCodes codes={recoveryCodes} saved={saved} onSaved={setSaved} />
      <Problem text={error && t("en", error)} />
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
    </Card>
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
      await Share.share({ message });
    } catch {
      setProblem(t("en", "phone.card.shareFailed"));
    }
  }
  return (
    <>
      <Text>{t("en", "secondStep.codesIntro")}</Text>
      <Text selectable style={styles.strong}>
        {codes.join("\n")}
      </Text>
      <Text variant="bodySmall">{t("en", "phone.codes.shareMeans")}</Text>
      <Button look="second" label={t("en", "phone.codes.share")} onPress={() => void onShare()} />
      <Problem text={problem} />
      <ManyChoices
        label={t("en", "secondStep.saveTitle")}
        hidesLabel
        choices={[{ value: "yes", label: t("en", "secondStep.savedThese") }]}
        values={saved ? ["yes"] : []}
        onChange={(on) => onSaved(on.length > 0)}
      />
    </>
  );
}
