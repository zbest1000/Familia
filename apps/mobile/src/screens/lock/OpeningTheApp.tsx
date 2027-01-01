import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { useState } from "react";
import { AccessibilityInfo, View } from "react-native";

import { GRACES, type Grace } from "../../lib/lock/away";
import { setGrace, turnQuick, useGrace, useQuickOn } from "../../lib/lock/lock";
import { useGo } from "../../navigation/go";
import { OneChoice, Part, Problem, Row, Rows, Switch, Text } from "../../ui";

import { useQuickName } from "./quick-words";

const WORDS = {
  0: "phone.lock.me.grace.now",
  60_000: "phone.lock.me.grace.one",
  300_000: "phone.lock.me.grace.five",
} as const;
// eslint-disable-next-line security/detect-object-injection -- one of our own numbers
const nameOf = (grace: Grace) => t("en", WORDS[grace]);

/** The PIN, the quick way and the time until it asks again. Nothing here turns the lock off. */
export function OpeningTheApp() {
  const go = useGo();
  const name = useQuickName();
  const isOn = useQuickOn();
  const grace = useGrace();
  /** What couldn't be changed the last time. It is said where they pressed. */
  const [failed, setFailed] = useState<"quick" | "grace" | null>(null);
  const why = (at: "quick" | "grace") => (failed === at ? t("en", "phone.lock.me.failed") : null);

  async function change(what: "quick" | "grace", job: () => Promise<void>) {
    setFailed(null);
    try {
      await job();
    } catch {
      setFailed(what);
      AccessibilityInfo.announceForAccessibility(t("en", "phone.lock.me.failed"));
    }
  }
  function onSwitch(next: boolean) {
    // That page asks for the PIN first.
    if (next) go.to("QuickOpen");
    else void change("quick", () => turnQuick(false));
  }
  return (
    <Part title={t("en", "phone.lock.me.title")}>
      <Rows>
        <Row title={t("en", "phone.lock.me.change")} onPress={() => go.to("ChangePin")} />
        {name ? (
          <Row
            title={t("en", `phone.lock.me.${name}`)}
            beside={
              <Switch
                hidesLabel
                label={t("en", `phone.lock.me.${name}`)}
                isOn={isOn}
                onChange={onSwitch}
              />
            }
          />
        ) : null}
      </Rows>
      <Problem text={why("quick")} />
      {/* Not before the phone has said what it has. */}
      {name === undefined ? null : (
        <Text variant="bodySmall" emphasis="secondary">
          {t("en", name ? `phone.lock.who.${name}` : "phone.lock.me.noQuick")}
        </Text>
      )}
      <View style={{ paddingTop: space.s2 }}>
        <OneChoice
          needed
          label={t("en", "phone.lock.me.grace")}
          hint={t("en", "phone.lock.me.grace.about")}
          problem={why("grace")}
          value={grace}
          choices={GRACES.map((value) => ({ value, label: nameOf(value) }))}
          onChange={(next) => {
            if (next === undefined || next === grace) return;
            // That page asks for the PIN first.
            if (next > grace) go.to("AskLater", { grace: next });
            else void change("grace", async () => void (await setGrace(next)));
          }}
        />
      </View>
    </Part>
  );
}
