import { t } from "@familia/copy";
import { CountryCode, emergencyNumber } from "@familia/domain";
import { space } from "@familia/tokens";
import { useState } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";

import { callNumber } from "../../lib/me/call";
import { countryName } from "../../lib/me/countries";
import { isTestVersion } from "../../lib/me/test-version";
import { Button, Text } from "../../ui";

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
  const found = numberIn(country);

  function onChoose(next: CountryCode) {
    setCountry(next);
    setChoosing(false);
    // The number is above what they pressed, where a screen reader doesn't notice it.
    const number = numberIn(next)?.number;
    AccessibilityInfo.announceForAccessibility(
      number
        ? `${t("en", "emergency.call.in", { country: countryName(next) })} ${number}`
        : t("en", "emergency.call.unknown"),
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
    />
  );

  if (!found || !country) {
    return (
      <View style={styles.all}>
        <View style={styles.near}>
          {country ? <Text emphasis="secondary">{countryName(country)}</Text> : null}
          <Text variant="h3">
            {t("en", country ? "emergency.call.unknown" : "emergency.call.noCountry")}
          </Text>
        </View>
        {limits}
        {choice}
      </View>
    );
  }
  const other = t("en", "phone.help.otherCountry");
  return (
    <View style={styles.all}>
      <Button
        look="call"
        role="link"
        label={t("en", "emergency.call", { number: found.number })}
        onPress={() => void callNumber(found.number)}
      />
      <View style={styles.near}>
        <Text>{t("en", "emergency.call.in", { country: countryName(country) })}</Text>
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
      <Text variant="legal" emphasis="secondary">
        {t("en", "emergency.call.source", { source: t("en", `emergency.source.${found.source}`) })}{" "}
        {found.url.replace("https://", "")}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  all: { gap: space.s3 },
  near: { gap: space.s1 },
});
