import { t } from "@familia/copy";

import { api } from "../../lib/api";
import { useLocale } from "../../lib/signed-in";
import { Closing, Empty, Fact, Facts, Part, Screen, Text, useLoad, WhenLoaded } from "../../ui";

import { byDay, dayInWords, numbersInWords, readingInWords } from "./words";

/** The numbers as they came. Nothing here compares them, or says what they mean. */
export function BroughtInScreen() {
  const locale = useLocale();
  const found = useLoad(() => api.broughtIn(), t("en", "healthApps.broughtIn.loadFailed"));
  return (
    <Screen parts intro={t("en", "healthApps.broughtIn.intro")} refresh={found.refresh}>
      <WhenLoaded of={found}>
        {({ days, measurements }) => (
          <>
            {days.length + measurements.length === 0 ? (
              <Empty kind="healthApps" text={t("en", "healthApps.broughtIn.none")} />
            ) : null}
            {measurements.length > 0 ? (
              <Part title={t("en", "healthApps.broughtIn.measurements")}>
                <Text variant="bodySmall" emphasis="secondary">
                  {t("en", "healthApps.broughtIn.measurements.about")}
                </Text>
                <Facts>
                  {measurements.map(({ id, reading, measuredOn }) => (
                    <Fact
                      key={id}
                      name={dayInWords(locale, measuredOn)}
                      value={readingInWords(locale, reading)}
                    />
                  ))}
                </Facts>
              </Part>
            ) : null}
            {byDay(days).map(({ day, app, numbers }) => (
              <Part key={`${day} ${app}`} title={dayInWords(locale, day)}>
                <Facts>
                  {numbersInWords(locale, numbers).map((line) => (
                    <Fact key={line.name} {...line} />
                  ))}
                </Facts>
                <Closing>{t("en", `healthApps.${app}`)}</Closing>
              </Part>
            ))}
          </>
        )}
      </WhenLoaded>
    </Screen>
  );
}
