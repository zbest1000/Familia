import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { HEALTH_TYPES, type HealthType } from "../../lib/health-source";
import { keepTime } from "../../lib/one-line";
import { listOf } from "../../lib/reminders/words";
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
  Screen,
  Switch,
  Text,
  useLoad,
  WhenLoaded,
} from "../../ui";

import { useHealthSync } from "./use-health-sync";
import { nameOf } from "./words";

import type { HealthSync, HealthView } from "../../lib/health-sync";

/** What they can look up. That nothing comes in by itself is said above it. */
const HOW = [
  "readOnly",
  "private",
  "choose",
  "when",
  "signIn",
  "deleted",
  "devices",
  "noMeaning",
] as const;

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
      <Fold title={t("en", "healthApps.how")}>
        {HOW.map((one) => (
          <Text key={one}>{t("en", `healthApps.how.${one}`, { app })}</Text>
        ))}
      </Fold>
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
      {/* Whether there are some is not known here: they can be from another phone too. */}
      <Rows>
        <Row
          title={t("en", "healthApps.broughtIn")}
          note={t("en", "healthApps.broughtIn.about")}
          onPress={() => go.to("BroughtIn")}
        />
      </Rows>
    </Screen>
  );
}

function Kinds({ sync, view }: { sync: HealthSync; view: HealthView }) {
  const app = nameOf(sync);
  const locale = useLocale();
  const on = view.on ?? [];
  /** The one that they pressed last, if the phone said no. That is a choice, and nothing broke. */
  const [saidNo, setSaidNo] = useState<HealthType | null>(null);
  const isRefused = (type: HealthType) => on.includes(type) && view.notAllowed.includes(type);
  const notAllowed = HEALTH_TYPES.filter((type) => type === saidNo || isRefused(type));
  // If it is only one, its row says so, and leads to the health app.
  const areSeveral = notAllowed.length > 1;
  const last =
    view.lastAt &&
    keepTime(
      new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(
        new Date(view.lastAt),
      ),
    );
  return (
    <Part title={t("en", "healthApps.choose")}>
      {areSeveral ? (
        <View style={styles.gap}>
          <View accessible accessibilityRole="alert">
            <Text>
              {t("en", "phone.care.notAllowed.some", {
                app,
                kinds: listOf(notAllowed.map((type) => t("en", `healthApps.type.${type}`))),
              })}
            </Text>
          </View>
          <ToHealthApp sync={sync} />
        </View>
      ) : null}
      <Rows>
        {HEALTH_TYPES.map((type) => (
          <Kind
            key={type}
            {...{ type, sync, areSeveral }}
            isWanted={on.includes(type)}
            isRefused={isRefused(type)}
            saidNo={saidNo === type}
            onSaidNo={(isNo) => setSaidNo(isNo ? type : null)}
          />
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
      {notAllowed.length === 0 ? <ToHealthApp sync={sync} /> : null}
    </Part>
  );
}

/**
 * One kind and its switch, which is on only while the kind really comes in: after the phone
 * allowed it, and not any more once the phone doesn't.
 */
function Kind({
  type,
  sync,
  isWanted,
  isRefused,
  saidNo,
  onSaidNo,
  areSeveral,
}: {
  type: HealthType;
  sync: HealthSync;
  isWanted: boolean;
  /** It was on, and the phone doesn't allow it any more. */
  isRefused: boolean;
  /** The phone said no just now, after they pressed it. */
  saidNo: boolean;
  onSaidNo: (isNo: boolean) => void;
  /** What is the same for several is said once, above all of them. */
  areSeveral: boolean;
}) {
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const name = t("en", `healthApps.type.${type}`);
  const isNotAllowed = saidNo || isRefused;
  // Right after a press also here, since the top of the list may be out of sight.
  const saysSo = problem === null && (saidNo || (isRefused && !areSeveral));

  async function turnOn() {
    setAsking(true);
    setProblem(null);
    onSaidNo(false);
    try {
      onSaidNo(!(await sync.turnOn(type)));
    } catch {
      setProblem(t("en", "healthApps.askFailed"));
    } finally {
      setAsking(false);
    }
  }
  async function turnOff() {
    setProblem(null);
    onSaidNo(false);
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
      {problem !== null || isNotAllowed ? (
        <View style={styles.below}>
          <Problem text={problem} />
          {saysSo ? (
            <View accessible accessibilityRole="alert">
              <Text variant="bodySmall" emphasis="secondary">
                {t("en", "healthApps.notAllowed", { app: nameOf(sync) })}
              </Text>
            </View>
          ) : null}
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
                label={t("en", "phone.care.leaveOff")}
                accessibilityLabel={`${t("en", "phone.care.leaveOff")}: ${name}`}
                disabled={asking}
                onPress={() => void turnOff()}
              />
            </View>
          ) : null}
          {isNotAllowed && !areSeveral ? <ToHealthApp sync={sync} /> : null}
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.s3 },
  below: { gap: space.s3, paddingHorizontal: space.s4, paddingBottom: space.s4 },
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: space.s3 },
});
