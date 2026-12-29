import { t } from "@familia/copy";
import { CountryCode, emergencyNumber } from "@familia/domain";
import { Text } from "@familia/ui-mobile";
import { useState } from "react";

import { callNumber } from "../../lib/me/call";
import { countryName } from "../../lib/me/countries";
import { isTestVersion } from "../../lib/me/test-version";
import { Button } from "../../ui";

import { CountryField, Part, styles } from "./parts";

/**
 * The emergency number of the person's country, or of another one for someone who travels. It
 * only opens the phone's own page for the call. Without a number that we know, it says so. One
 * that nobody has reviewed is only in the test version, with a line that says that.
 */
export function CallNumber({ country: home }: { country: string | null }) {
  const [country, setCountry] = useState(CountryCode.safeParse(home).data ?? null);
  const found = emergencyNumber(country, { isTestVersion: isTestVersion() });
  return (
    <Part title={t("en", "emergency.call.title")}>
      {found && country ? (
        <>
          <Button
            role="link"
            label={t("en", "emergency.call", { number: found.number })}
            onPress={() => void callNumber(found.number)}
          />
          <Text>{t("en", "emergency.call.in", { country: countryName(country) })}</Text>
          {found.isReviewed ? null : (
            <Text style={styles.strong}>{t("en", "emergency.call.notReviewed")}</Text>
          )}
          {/* Not a link: the app doesn't lead to other sites. */}
          <Text variant="bodySmall" emphasis="secondary">
            {t("en", "emergency.call.source", {
              source: t("en", `emergency.source.${found.source}`),
            })}{" "}
            {found.url.replace("https://", "")}
          </Text>
        </>
      ) : (
        <Text>{t("en", country ? "emergency.call.unknown" : "emergency.call.noCountry")}</Text>
      )}
      <CountryField
        label={t("en", "emergency.call.country")}
        value={country}
        onChange={setCountry}
      />
      <Text variant="bodySmall" emphasis="secondary">
        {t("en", "emergency.call.limits")}
      </Text>
    </Part>
  );
}
