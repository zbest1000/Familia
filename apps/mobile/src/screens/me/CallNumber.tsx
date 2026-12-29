import { t } from "@familia/copy";
import { CountryCode, emergencyNumber } from "@familia/domain";
import { space } from "@familia/tokens";
import { useState, type ReactNode } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";

import { callNumber } from "../../lib/me/call";
import { countryName } from "../../lib/me/countries";
import { isTestVersion } from "../../lib/me/test-version";
import { Button, IntoView, Text } from "../../ui";

import { CountryField } from "./parts";

const numberIn = (country: CountryCode | null) =>
  emergencyNumber(country, { isTestVersion: isTestVersion() });

/**
 * The emergency number of the person's country, or of another one for someone who travels. It is
 * the first thing on its page, so it has no title above it. It only opens the phone's own page for
 * the call. Without a number that we know, it says so. One that nobody has reviewed is only in the
 * test version, with a line that says that.
 */
export function CallNumber({ country: home }: { country: string | null }) {
  const [country, setCountry] = useState(CountryCode.safeParse(home).data ?? null);
  const [isChoosing, setChoosing] = useState(false);
  /** How often they chose a country. */
  const [times, setTimes] = useState(0);
  const found = numberIn(country);

  function onChoose(next: CountryCode) {
    setCountry(next);
    setChoosing(false);
    setTimes((before) => before + 1);
    // The number is above what they pressed, where a screen reader doesn't notice it.
    const number = numberIn(next)?.number;
    const country = countryName(next);
    AccessibilityInfo.announceForAccessibility(
      number
        ? `${t("en", "phone.help.numberIn", { country })}, ${number}`
        : t("en", "phone.help.noNumber", { country }),
    );
  }
  const limits = <Text>{t("en", "emergency.call.limits")}</Text>;
  // Without a value it is open: whoever sees it wants to choose.
  const choice = (
    <CountryField
      key={country}
      label={t("en", "emergency.call.country")}
      value={null}
      onChange={onChoose}
      // Only after "Another country": where no number is known, the keyboard would cover that.
      startsInField={isChoosing}
    />
  );
  // While they looked for a country the page moved down to the field. The number is what they want.
  const seen = (number: ReactNode) => (
    <IntoView key={times} stays={times === 0}>
      {number}
    </IntoView>
  );

  if (!found || !country) {
    return (
      <View style={styles.all}>
        {seen(
          <Text variant="h3">
            {country
              ? t("en", "phone.help.noNumber", { country: countryName(country) })
              : t("en", "emergency.call.noCountry")}
          </Text>,
        )}
        {limits}
        {choice}
      </View>
    );
  }
  const other = t("en", "phone.help.otherCountry");
  return (
    <View style={styles.all}>
      {seen(
        <Button
          look="call"
          role="link"
          label={t("en", "emergency.call", { number: found.number })}
          onPress={() => void callNumber(found.number)}
        />,
      )}
      <View style={styles.near}>
        <Text>{t("en", "phone.help.numberIn", { country: countryName(country) })}</Text>
        {found.isReviewed ? null : <Text strong>{t("en", "emergency.call.notReviewed")}</Text>}
        {limits}
      </View>
      {isChoosing ? (
        <View style={styles.near}>
          {choice}
          <Button
            look="quiet"
            label={t("en", "action.cancel")}
            onPress={() => setChoosing(false)}
          />
        </View>
      ) : (
        <Button
          look="quiet"
          label={other}
          accessibilityLabel={`${other}, ${t("en", "emergency.call.country")}: ${countryName(country)}`}
          onPress={() => setChoosing(true)}
        />
      )}
      {/* Not a link: the app doesn't lead to other sites. */}
      <View>
        <Text variant="legal" emphasis="secondary">
          {t("en", "emergency.call.source", {
            source: t("en", `emergency.source.${found.source}`),
          })}
        </Text>
        <Text variant="legal" emphasis="secondary">
          {found.url.replace("https://", "")}
        </Text>
      </View>
    </View>
  );
}

/**
 * What the page behind the code says of the number, in words. For the preview: whoever only checks
 * a form there must not call by mistake.
 */
export function NumberInWords({ country: home }: { country: string | null }) {
  const country = CountryCode.safeParse(home).data;
  if (!country) return <Text>{t("en", "phone.help.check.noCountry")}</Text>;
  const found = numberIn(country);
  const name = countryName(country);
  return (
    <View style={styles.near}>
      <Text>
        {found
          ? t("en", "phone.help.check.number", { country: name, number: found.number })
          : t("en", "phone.help.check.noNumber", { country: name })}
      </Text>
      {found && !found.isReviewed ? (
        <Text strong>{t("en", "emergency.call.notReviewed")}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  all: { gap: space.s3 },
  near: { gap: space.s1 },
});
