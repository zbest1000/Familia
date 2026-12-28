"use client";

import { t } from "@familia/copy";
import { emergencyNumber } from "@familia/domain";
import { Card, Heading, Text } from "@familia/ui-web";
import { useId, useMemo, useState } from "react";

import { MAIN_LINK } from "@/lib/buttons";
import { countries } from "@/lib/details-form";
import { Labelled } from "@/lib/field";
import { useOnlyTesters } from "@/lib/testers";

/**
 * The emergency number of the person's country, or of another one for someone who travels. It
 * only opens the phone's own page for the call. Without a number that we know, it says so. One
 * that nobody has reviewed is only in the test version, with a line that says that.
 */
export function CallNumber({ country: home }: { country: string | null }) {
  const id = useId();
  const [country, setCountry] = useState(home ?? "");
  const all = useMemo(countries, []);
  const isTestVersion = useOnlyTesters();
  const found = emergencyNumber(country || null, { isTestVersion });
  const name = all.find(({ code }) => code === country)?.name ?? country;
  return (
    <Card className="flex flex-col items-start gap-3">
      <Heading level={2} className="!text-xl">
        {t("en", "emergency.call.title")}
      </Heading>
      <div aria-live="polite" className="flex flex-col items-start gap-2">
        {found ? (
          <>
            <a href={`tel:${found.number}`} className={MAIN_LINK}>
              {t("en", "emergency.call", { number: found.number })}
            </a>
            <Text>{t("en", "emergency.call.in", { country: name })}</Text>
            {found.isReviewed ? null : (
              <Text className="text-sm font-medium">{t("en", "emergency.call.notReviewed")}</Text>
            )}
            <a
              // eslint-disable-next-line no-restricted-syntax -- not a page of ours
              href={found.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center text-sm underline"
            >
              {t("en", "emergency.call.source", {
                source: t("en", `emergency.source.${found.source}`),
              })}
            </a>
          </>
        ) : (
          <Text>{t("en", country ? "emergency.call.unknown" : "emergency.call.noCountry")}</Text>
        )}
      </div>
      <div className="w-full">
        <Labelled id={id} label={t("en", "emergency.call.country")} problem={null}>
          {(shared) => (
            <select {...shared} value={country} onChange={(e) => setCountry(e.target.value)}>
              {home ? null : <option value="">{t("en", "emergency.call.choose")}</option>}
              {all.map(({ code, name }) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </select>
          )}
        </Labelled>
      </div>
      <Text emphasis="secondary" className="text-sm">
        {t("en", "emergency.call.limits")}
      </Text>
    </Card>
  );
}
