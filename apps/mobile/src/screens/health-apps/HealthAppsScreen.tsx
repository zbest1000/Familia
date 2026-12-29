import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { useCallback, useState } from "react";
import { Alert, StyleSheet, View } from "react-native";

import { HEALTH_TYPES, type HealthType } from "../../lib/health-source";
import { useLocale } from "../../lib/signed-in";
import { useGo } from "../../navigation/go";
import {
  Button,
  Card,
  Heading,
  Problem,
  Row,
  Rows,
  Screen,
  Text,
  useBack,
  useLoad,
  WhenLoaded,
} from "../../ui";

import { useHealthSync } from "./use-health-sync";

import type { HealthSync, HealthView } from "../../lib/health-sync";

const HOW = [
  ...(["choose", "readOnly", "when", "signIn", "private", "deleted", "devices"] as const),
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

/** The name that the person knows: "Apple Health" or "Health Connect". */
const nameOf = ({ source }: HealthSync) => t("en", `healthApps.${source.app}`);

async function openApp(sync: HealthSync) {
  try {
    await sync.source.open();
  } catch {
    Alert.alert(t("en", "healthApps.notOpened", { app: nameOf(sync) }));
  }
}

function ForThisPhone({ sync }: { sync: HealthSync }) {
  const { view } = useHealthSync();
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
    <Screen intro={t("en", "healthApps.intro", { app })}>
      <Card style={styles.card}>
        <Heading level={3}>{t("en", "healthApps.how")}</Heading>
        {HOW.map((one) => (
          <Text key={one}>{t("en", `healthApps.how.${one}`, { app })}</Text>
        ))}
      </Card>
      <WhenLoaded of={found}>
        {(state) =>
          state === "ready" ? (
            <Kinds sync={sync} view={view} />
          ) : (
            <Card style={styles.card}>
              <Text>
                {t("en", state === "missing" ? "healthApps.missing" : "healthApps.needsUpdate", {
                  app,
                })}
              </Text>
              {state === "needs_update" ? (
                <Button
                  role="link"
                  label={t("en", "healthApps.getApp", { app })}
                  onPress={() => void openApp(sync)}
                />
              ) : null}
            </Card>
          )
        }
      </WhenLoaded>
      <BroughtInAndDelete sync={sync} />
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
    <>
      <Heading>{t("en", "healthApps.choose")}</Heading>
      {HEALTH_TYPES.map((type) => (
        <Kind key={type} type={type} sync={sync} view={view} />
      ))}
      {on.length > 0 ? (
        <Card style={styles.card}>
          {last ? <Text>{t("en", "healthApps.last", { time: last })}</Text> : null}
          <Problem text={view.problem} />
          {view.leftOut ? <Text>{t("en", "healthApps.leftOut")}</Text> : null}
          <Button
            label={t("en", "healthApps.now")}
            busy={view.busy}
            busyLabel={t("en", "healthApps.busy")}
            onPress={() => void sync.bringIn()}
          />
          {sync.source.tellsRefusal ? null : <Text>{t("en", "healthApps.appleSilent")}</Text>}
        </Card>
      ) : null}
      <Text emphasis="secondary">{t("en", "healthApps.phoneStillAllows", { app })}</Text>
      <Button
        look="quiet"
        role="link"
        label={t("en", "healthApps.openApp", { app })}
        onPress={() => void openApp(sync)}
      />
    </>
  );
}

function Kind({ type, sync, view }: { type: HealthType; sync: HealthSync; view: HealthView }) {
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const app = nameOf(sync);
  const name = t("en", `healthApps.type.${type}`);
  const isOn = view.on?.includes(type) ?? false;
  const isRefused = isOn && view.notAllowed.includes(type);
  const notAllowed = t("en", "healthApps.notAllowed", { app });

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
  const button = (key: "turnOn" | "turnOff" | "allowAgain") => ({
    label: t("en", `healthApps.${key}`),
    accessibilityLabel: t("en", `healthApps.${key}.said`, { type: name }),
  });

  return (
    <Card style={styles.card}>
      <View>
        <Heading level={3}>{name}</Heading>
        <Text emphasis="secondary">{t("en", `healthApps.type.${type}.about`)}</Text>
      </View>
      <Text>{t("en", isOn ? "healthApps.on" : "healthApps.off")}</Text>
      <Problem text={problem ?? (isRefused ? notAllowed : null)} />
      <View style={styles.buttons}>
        {isRefused ? (
          <Button {...button("allowAgain")} busy={asking} onPress={() => void turnOn()} />
        ) : null}
        {isOn ? (
          <Button look="second" {...button("turnOff")} onPress={() => void turnOff()} />
        ) : (
          <Button look="second" {...button("turnOn")} busy={asking} onPress={() => void turnOn()} />
        )}
      </View>
    </Card>
  );
}

function BroughtInAndDelete({ sync }: { sync: HealthSync }) {
  const go = useGo();
  const [step, setStep] = useState<"" | "sure" | "busy" | "done">("");
  const [problem, setProblem] = useState<string | null>(null);
  const isSure = step === "sure" || step === "busy";
  useBack(
    useCallback(() => {
      if (!isSure) return false;
      setStep("");
      return true;
    }, [isSure]),
  );

  async function deleteAll() {
    setStep("busy");
    setProblem(null);
    const { isKept, isDeleted } = await sync.deleteAll();
    if (!isDeleted) {
      setProblem(t("en", isKept ? "healthApps.delete.failed" : "healthApps.delete.notKeptEither"));
    } else if (!isKept) setProblem(t("en", "healthApps.notKept"));
    setStep(isDeleted ? "done" : "sure");
  }

  return (
    <>
      <Rows>
        <Row
          title={t("en", "healthApps.broughtIn")}
          note={t("en", "healthApps.broughtIn.about")}
          onPress={() => go.to("BroughtIn")}
        />
      </Rows>
      {step === "done" ? (
        <View accessibilityLiveRegion="polite">
          <Text>{t("en", "healthApps.delete.done")}</Text>
          <Problem text={problem} />
        </View>
      ) : null}
      {isSure ? (
        <Card style={styles.card}>
          <Heading level={3}>{t("en", "healthApps.delete")}</Heading>
          <Text>{t("en", "healthApps.delete.about", { app: nameOf(sync) })}</Text>
          <Text>{t("en", "healthApps.delete.otherPhone")}</Text>
          <Problem text={problem} />
          <View style={styles.buttons}>
            <Button
              label={t("en", "healthApps.delete.sure")}
              busy={step === "busy"}
              busyLabel={t("en", "healthApps.delete.busy")}
              onPress={() => void deleteAll()}
            />
            <Button
              look="second"
              label={t("en", "healthApps.delete.keep")}
              disabled={step === "busy"}
              onPress={() => setStep("")}
            />
          </View>
        </Card>
      ) : (
        <Button look="quiet" label={t("en", "healthApps.delete")} onPress={() => setStep("sure")} />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.s3 },
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: space.s3 },
});
