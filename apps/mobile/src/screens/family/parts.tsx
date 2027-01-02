// What the pages about families share.

import { LEGAL, t } from "@familia/copy";
import { space } from "@familia/tokens";
import { useRef, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { useMe } from "../../lib/signed-in";
import { useGo } from "../../navigation/go";
import {
  Button,
  Checkbox,
  IntoView,
  Problem,
  readFrom,
  Row,
  Rows,
  Said,
  Screen,
  Text,
} from "../../ui";
import { useFindable } from "../../ui/page";

/** The version of the text that is in this app, and so the one that they agree to. */
export const ACCEPT = { family_name_age: LEGAL.family_name_age.version };

/** What was done, or why not. `count` makes the same words new again. */
export type Word = {
  done?: string | null;
  problem?: string | null;
  /** Nobody knows whether it worked. Then `problem` is no mistake of theirs. */
  isUnsure?: boolean;
  count: number;
};

/**
 * At the top of a page with several things to press, which goes there: they may be far below.
 * `onLook`: to look at how it is now, if nobody knows.
 */
export function WordHere({ word, onLook }: { word: Word | null; onLook?: () => void }) {
  if (!word || (!word.done && !word.problem)) return null;
  return (
    <IntoView key={word.count}>
      <Said text={word.done ?? null} />
      <View style={styles.part}>
        <Problem text={word.problem ?? null} isUnsure={word.isUnsure ?? false} />
        {word.isUnsure && onLook ? (
          <Button look="second" label={t("en", "sharing.lookAgain")} onPress={onLook} />
        ) : null}
      </View>
    </IntoView>
  );
}

/**
 * Who would see their name and age, the whole text, and the box. It is empty whenever a page opens, and
 * they are asked each time, as on the website. `name`: the page goes to it if it is missing.
 */
export function Agree({
  whoSees,
  name = "agrees",
  isOn,
  onChange,
  isMissing,
  disabled = false,
}: {
  whoSees?: string;
  name?: string;
  isOn: boolean;
  onChange: (isOn: boolean) => void;
  isMissing: boolean;
  disabled?: boolean;
}) {
  const go = useGo();
  const problem = useRef<View>(null);
  const label = t("en", "family.agree");
  const box = useFindable(name, label, () => readFrom(problem));
  return (
    <View style={styles.part}>
      {whoSees ? <Text>{whoSees}</Text> : null}
      <Rows>
        <Row
          title={t("en", "phone.agree.read", { title: LEGAL.family_name_age.title })}
          onPress={() => go.to("AgreedText", { kind: "family_name_age" })}
        />
      </Rows>
      <View ref={box} collapsable={false} style={styles.part}>
        <Checkbox label={label} isOn={isOn} onChange={onChange} disabled={disabled} />
        <View ref={problem} collapsable={false}>
          <Problem text={isMissing ? t("en", "family.agree.missing") : null} />
        </View>
      </View>
    </View>
  );
}

/** In place of a page about a family that they are not in. Nothing of the family stays in sight. */
export function Gone({ why }: { why: string }) {
  const go = useGo();
  return (
    <Screen title={t("en", "family.one.title")}>
      <Text>{why}</Text>
      <Button label={t("en", "family.one.back")} onPress={() => go.to("Family")} />
    </Screen>
  );
}

/** Without families on the server, no way leads to these pages, and they say nothing. */
export function OnlyWithFamilies({ children }: { children: ReactNode }) {
  const { familyEnabled } = useMe();
  if (familyEnabled) return children;
  return (
    <Screen>
      <Text>{t("en", "join.notAvailable")}</Text>
    </Screen>
  );
}

export const styles = StyleSheet.create({
  part: { gap: space.s3 },
  near: { gap: space.s1 },
});
