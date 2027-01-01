import { t, type CopyKey } from "@familia/copy";
import { space } from "@familia/tokens";
import { useState, useSyncExternalStore } from "react";
import { AccessibilityInfo, Platform, StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { glanceNow, look, onGlance, turnSwitch, type GlanceView } from "../../lib/glance/keep";
import { useGo } from "../../navigation/go";
import {
  Button,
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
  type Loaded,
} from "../../ui";

import type { SwitchName } from "../../lib/glance/switches";

const isAndroid = () => Platform.OS === "android";
/** The words for this phone, where an Android phone has other ones. */
const here = (iPhone: CopyKey, android: CopyKey): string => t("en", isAndroid() ? android : iPhone);

/** The oldest iPhone system whose widgets we have. */
const OLDEST_IOS = 17;
const isTooOld = () =>
  Platform.OS === "ios" && Number.parseInt(String(Platform.Version), 10) < OLDEST_IOS;

/** What is shown outside the app. All of it is off until they turn it on here. */
export function GlanceScreen() {
  // Again each time they come back.
  const found = useLoad(look, t("en", "phone.out.loadFailed"));
  const view = useSyncExternalStore(onGlance, glanceNow);
  const switches = { ...found, data: view };
  return (
    <Screen parts intro={t("en", "phone.out.intro")}>
      {isTooOld() ? <Text>{t("en", "phone.out.needsNewer")}</Text> : <Widgets of={switches} />}
      {isAndroid() ? null : (
        <Part title={t("en", "phone.out.siri")}>
          {/* The widgets above say already that nobody knows yet, or why not. */}
          {isTooOld() ? (
            <WhenLoaded of={switches}>{(view) => <SiriSwitch view={view} />}</WhenLoaded>
          ) : view ? (
            <SiriSwitch view={view} />
          ) : null}
          <View style={styles.phrases}>
            {PHRASES.map((key) => (
              <Text key={key}>{t("en", key)}</Text>
            ))}
          </View>
        </Part>
      )}
      <Part title={here("phone.out.lost", "phone.out.lost.android")}>
        <Text>{here("phone.out.lost.about", "phone.out.lost.about.android")}</Text>
      </Part>
      <Part title={t("en", "phone.out.emergency")}>
        <Text>{here("phone.out.emergency.about", "phone.out.emergency.about.android")}</Text>
      </Part>
    </Screen>
  );
}

/** What can be said. Only the first one needs the switch. */
const PHRASES = [
  "phone.out.siri.say.dose",
  "phone.out.siri.say.checkIn",
  "phone.out.siri.say.card",
] as const;

function SiriSwitch({ view }: { view: GlanceView }) {
  return (
    <Rows>
      <One name="siri" title="phone.out.siri.log" about="phone.out.siri.log.about" view={view} />
    </Rows>
  );
}

function Widgets({ of }: { of: Pick<Loaded<GlanceView>, "data" | "failed" | "reload"> }) {
  return (
    <Part title={here("phone.out.home", "phone.out.home.android")}>
      <WhenLoaded of={of}>{(view) => <Switches view={view} />}</WhenLoaded>
      {/* Always in sight, and never only after something is turned on. */}
      <Text>{here("phone.out.whoSees", "phone.out.whoSees.android")}</Text>
      {Platform.OS === "android" ? <Text>{t("en", "phone.out.stays.android")}</Text> : null}
      <Fold title={t("en", "phone.out.add")}>
        <Text>{here("phone.out.add.iphone", "phone.out.add.android")}</Text>
      </Fold>
    </Part>
  );
}

function Switches({ view }: { view: GlanceView }) {
  const go = useGo();
  // If nobody knows, they can turn it on all the same. It shows once there is an answer.
  const card = useLoad(async () => ({ isThere: (await api.shownEmergencyCard()).card !== null }));
  const hasNone = card.data?.isThere === false;
  return (
    <>
      {hasNone ? (
        <View style={styles.gap}>
          <Text>{t("en", "phone.out.card.makeFirst")}</Text>
          <Button
            look="second"
            label={t("en", "emergency.make")}
            onPress={() => go.to("EmergencyEdit")}
          />
        </View>
      ) : null}
      <Rows>
        <One name="nextDose" title="widget.dose" about="phone.out.dose.about" view={view} />
        <One
          name="checkIn"
          title="widget.checkIn"
          about={isAndroid() ? "phone.out.checkIn.about" : "phone.out.checkIn.about.iphone"}
          view={view}
        />
        <One
          name="allergies"
          title="phone.home.emergency"
          about="phone.out.card.about"
          view={view}
          // One that is on can always be turned off.
          disabled={hasNone && !view.on.has("allergies")}
        />
      </Rows>
    </>
  );
}

function One({
  name,
  title,
  about,
  view,
  disabled = false,
}: {
  name: SwitchName;
  title: CopyKey;
  about: CopyKey;
  view: GlanceView;
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<CopyKey | null>(null);
  /** A screen reader doesn't notice it by itself. */
  const say = (key: CopyKey) => AccessibilityInfo.announceForAccessibility(t("en", key));
  async function turn(isOn: boolean) {
    setBusy(true);
    setProblem(null);
    try {
      await turnSwitch(name, isOn);
      if (isOn && glanceNow()?.notYet.has(name)) say("phone.out.notYet");
    } catch {
      const why = isOn ? "phone.out.notOn" : "phone.out.notOff";
      setProblem(why);
      say(why);
    } finally {
      setBusy(false);
    }
  }
  const isOn = view.on.has(name);
  const isNotYet = !busy && problem === null && view.notYet.has(name);
  return (
    <>
      <Row
        title={t("en", title)}
        note={[t("en", about)]}
        beside={
          <Switch
            hidesLabel
            label={t("en", title)}
            isOn={isOn}
            busy={busy}
            disabled={disabled}
            onChange={(next) => void turn(next)}
          />
        }
      />
      {problem || isNotYet ? (
        <View style={styles.below}>
          <Problem text={problem && t("en", problem)} />
          {isNotYet ? (
            <Text variant="bodySmall" emphasis="secondary">
              {t("en", "phone.out.notYet")}
            </Text>
          ) : null}
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.s3 },
  phrases: { gap: space.s1 },
  below: { gap: space.s3, paddingHorizontal: space.s4, paddingBottom: space.s4 },
});
