import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { useState } from "react";
import { View } from "react-native";

import { api } from "../../lib/api";
import { useLocale } from "../../lib/signed-in";
import {
  Closing,
  Empty,
  Fact,
  Facts,
  Part,
  Problem,
  Said,
  Screen,
  Text,
  useLoad,
  WhenLoaded,
} from "../../ui";
import { AskQuietly } from "../me/care-parts";

import { useHealthSync } from "./use-health-sync";
import { byDay, dayInWords, nameOf, numbersInWords, readingInWords } from "./words";

import type { HealthSync } from "../../lib/health-sync";
import type { HealthApp } from "@familia/domain";

const from = (app: HealthApp) => t("en", "phone.care.from", { app: t("en", `healthApps.${app}`) });

/** The numbers as they came. Nothing here compares them, or says what they mean. */
export function BroughtInScreen() {
  const locale = useLocale();
  const { sync } = useHealthSync();
  const found = useLoad(() => api.broughtIn(), t("en", "healthApps.broughtIn.loadFailed"));
  return (
    <Screen parts intro={t("en", "healthApps.broughtIn.intro")} refresh={found.refresh}>
      <WhenLoaded of={found}>
        {({ days, measurements }) => {
          const apps = [...new Set(days.map(({ source }) => source))];
          const [one, ...others] = apps;
          return (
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
              {byDay(days).map(({ day, app, numbers }, at) => (
                <View key={`${day} ${app}`} style={{ gap: space.s2 }}>
                  {/* Said once, right above the first of them, if it is the same for all days. */}
                  {at === 0 && one && others.length === 0 ? (
                    <Text variant="bodySmall" emphasis="secondary">
                      {from(one)}
                    </Text>
                  ) : null}
                  <Part title={dayInWords(locale, day)}>
                    <Facts>
                      {numbersInWords(locale, numbers).map((line) => (
                        <Fact key={line.name} {...line} />
                      ))}
                    </Facts>
                    {others.length > 0 ? <Closing>{from(app)}</Closing> : null}
                  </Part>
                </View>
              ))}
              {sync ? (
                <DeleteAll
                  sync={sync}
                  hasSome={days.length + measurements.length > 0}
                  onDeleted={found.refresh}
                />
              ) : null}
            </>
          );
        }}
      </WhenLoaded>
    </Screen>
  );
}

/** All at once, and only if there are some. That they are gone is still said after that. */
function DeleteAll({
  sync,
  hasSome,
  onDeleted,
}: {
  sync: HealthSync;
  hasSome: boolean;
  onDeleted: () => Promise<void>;
}) {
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
    void onDeleted();
  }

  return (
    <>
      <Said text={said} />
      <Problem text={problem} />
      {hasSome ? (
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
      ) : null}
    </>
  );
}
