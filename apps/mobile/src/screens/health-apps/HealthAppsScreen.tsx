import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { HEALTH_TYPES, type HealthType } from "../../lib/health-source";
import { useLocale } from "../../lib/signed-in";
import { useGo } from "../../navigation/go";
import {
  Button,
  Card,
  Fold,
  Part,
  Problem,
  Row,
  Rows,
  Said,
  Screen,
  Switch,
  Text,
  useLoad,
  WhenLoaded,
} from "../../ui";
import { AskQuietly } from "../me/care-parts";

import { useHealthSync } from "./use-health-sync";

import type { HealthSync, HealthView } from "../../lib/health-sync";

/** What they should know before they turn anything on, and what they can look up. */
const FIRST = ["readOnly", "private"] as const;
const HOW = ["choose", "when", "signIn", "deleted", "devices", "noMeaning"] as const;

export function HealthAppsScreen() {
  const { sync } = useHealthSync();
  if (!sync) {
    return (
      <Screen>
        <Text>{t("en", "healthApps.missingAny")}</Text>
      </Screen>
    );
  }
  return <ForThisPhone sync={sync} />;
}

/** The name that the person knows: "Apple Health" or "Health Connect". */
const nameOf = ({ source }: HealthSync) => t("en", `healthApps.${source.app}`);

/** Leaves the app, for the health app or the place to get it. */
function ToHealthApp({ sync, isNeeded = false }: { sync: HealthSync; isNeeded?: boolean }) {
  const [isShut, setShut] = useState(false);
  const app = nameOf(sync);
  async function open() {
    setShut(false);
    try {
      await sync.source.open();
    } catch {
      setShut(true);
    }
  }
  return (
    <>
      <Button
        look={isNeeded ? "main" : "quiet"}
        role="link"
        label={t("en", isNeeded ? "healthApps.getApp" : "healthApps.openApp", { app })}
        onPress={() => void open()}
      />
      <Problem text={isShut ? t("en", "healthApps.notOpened", { app }) : null} />
    </>
  );
}

function ForThisPhone({ sync }: { sync: HealthSync }) {
  const { view } = useHealthSync();
  const go = useGo();
  const app = nameOf(sync);
  // Again each time they come back, since they may have changed it in the health app.
  const found = useLoad(
    async () => {
      const state = await sync.source.find();
      if (state === "ready") await sync.look();
      return state;
    },
    t("en", "healthApps.stateFailed"),
  );

  return (
    <Screen parts intro={t("en", "healthApps.intro", { app })}>
      <View style={styles.gap}>
        {FIRST.map((one) => (
          <Text key={one}>{t("en", `healthApps.how.${one}`, { app })}</Text>
        ))}
        <Fold title={t("en", "healthApps.how")}>
          {HOW.map((one) => (
            <Text key={one}>{t("en", `healthApps.how.${one}`, { app })}</Text>
          ))}
        </Fold>
      </View>
      <WhenLoaded of={found}>
        {(state) =>
          state === "ready" ? (
            <Kinds sync={sync} view={view} />
          ) : (
            <Card style={styles.gap}>
              <Text>
                {t("en", state === "missing" ? "healthApps.missing" : "healthApps.needsUpdate", {
                  app,
                })}
              </Text>
              {state === "needs_update" ? <ToHealthApp isNeeded sync={sync} /> : null}
            </Card>
          )
        }
      </WhenLoaded>
      <View style={styles.gap}>
        <Rows>
          <Row
            title={t("en", "healthApps.broughtIn")}
            note={t("en", "healthApps.broughtIn.about")}
            onPress={() => go.to("BroughtIn")}
          />
        </Rows>
        <DeleteAll sync={sync} />
      </View>
    </Screen>
  );
}

function Kinds({ sync, view }: { sync: HealthSync; view: HealthView }) {
  const app = nameOf(sync);
  const locale = useLocale();
  const on = view.on ?? [];
  const last =
    view.lastAt &&
    new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(
      new Date(view.lastAt),
    );
  return (
    <Part title={t("en", "healthApps.choose")}>
      <Rows>
        {HEALTH_TYPES.map((type) => (
          <Kind key={type} type={type} sync={sync} view={view} />
        ))}
      </Rows>
      {on.length > 0 ? (
        <>
          <Problem text={view.problem} />
          {view.leftOut ? <Text>{t("en", "healthApps.leftOut")}</Text> : null}
          <Button
            look="second"
            label={t("en", "healthApps.now")}
            busy={view.busy}
            busyLabel={t("en", "healthApps.busy")}
            onPress={() => void sync.bringIn()}
          />
          {last ? (
            <Text variant="bodySmall" emphasis="secondary">
              {t("en", "healthApps.last", { time: last })}
            </Text>
          ) : null}
          {sync.source.tellsRefusal ? null : <Text>{t("en", "healthApps.appleSilent")}</Text>}
        </>
      ) : null}
      <Text variant="bodySmall" emphasis="secondary">
        {t("en", "healthApps.phoneStillAllows", { app })}
      </Text>
      <ToHealthApp sync={sync} />
    </Part>
  );
}

/**
 * One kind and its switch, which is on only while the kind really comes in: after the phone
 * allowed it, and not any more once the phone doesn't.
 */
function Kind({ type, sync, view }: { type: HealthType; sync: HealthSync; view: HealthView }) {
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const name = t("en", `healthApps.type.${type}`);
  const isWanted = view.on?.includes(type) ?? false;
  const isRefused = isWanted && view.notAllowed.includes(type);
  const notAllowed = t("en", "healthApps.notAllowed", { app: nameOf(sync) });
  const says = problem ?? (isRefused ? notAllowed : null);

  async function turnOn() {
    setAsking(true);
    setProblem(null);
    try {
      if (!(await sync.turnOn(type))) setProblem(notAllowed);
    } catch {
      setProblem(t("en", "healthApps.askFailed"));
    } finally {
      setAsking(false);
    }
  }
  async function turnOff() {
    setProblem(null);
    try {
      await sync.turnOff(type);
    } catch {
      setProblem(t("en", "healthApps.notKept"));
    }
  }

  return (
    <>
      <Row
        title={name}
        note={[t("en", `healthApps.type.${type}.about`)]}
        beside={
          <Switch
            hidesLabel
            label={name}
            isOn={isWanted && !isRefused}
            busy={asking}
            onChange={(next) => void (next ? turnOn() : turnOff())}
          />
        }
      />
      {says || isRefused ? (
        <View style={styles.below}>
          <Problem text={says} />
          {isRefused ? (
            <View style={styles.buttons}>
              <Button
                look="second"
                label={t("en", "phone.care.allowAgain")}
                accessibilityLabel={`${t("en", "phone.care.allowAgain")}: ${name}`}
                busy={asking}
                onPress={() => void turnOn()}
              />
              <Button
                look="quiet"
                label={t("en", "healthApps.turnOff")}
                accessibilityLabel={t("en", "healthApps.turnOff.said", { type: name })}
                disabled={asking}
                onPress={() => void turnOff()}
              />
            </View>
          ) : null}
        </View>
      ) : null}
    </>
  );
}

function DeleteAll({ sync }: { sync: HealthSync }) {
  const [said, setSaid] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  /** Fails with what the question then says. */
  async function deleteAll() {
    setSaid(null);
    setProblem(null);
    const { isKept, isDeleted } = await sync.deleteAll();
    if (!isDeleted) {
      throw new Error(
        t("en", isKept ? "healthApps.delete.failed" : "healthApps.delete.notKeptEither"),
      );
    }
    setSaid(t("en", "healthApps.delete.done"));
    if (!isKept) setProblem(t("en", "healthApps.notKept"));
  }

  return (
    <>
      <Said text={said} />
      <Problem text={problem} />
      <AskQuietly
        open={t("en", "healthApps.delete")}
        label={t("en", "healthApps.delete")}
        title={t("en", "healthApps.delete")}
        text={[
          t("en", "healthApps.delete.about", { app: nameOf(sync) }),
          t("en", "healthApps.delete.otherPhone"),
        ].join("\n\n")}
        yes={t("en", "healthApps.delete.sure")}
        no={t("en", "healthApps.delete.keep")}
        why={(err) => (err instanceof Error ? err.message : t("en", "healthApps.delete.failed"))}
        onYes={deleteAll}
      />
    </>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.s3 },
  below: { gap: space.s3, paddingHorizontal: space.s4, paddingBottom: space.s4 },
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: space.s3 },
});
