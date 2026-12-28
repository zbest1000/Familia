"use client";

import { t } from "@familia/copy";
import { emergencyNumber } from "@familia/domain";
import { Card, Heading, Text } from "@familia/ui-web";
import { useId, useMemo, useState } from "react";

import { MAIN_LINK } from "@/lib/buttons";
import { countries } from "@/lib/details-form";
import { Labelled } from "@/lib/field";

/**
 * The emergency number of the person's country, or of another one for someone who travels. It
 * only opens the phone's own page for the call. Without a number that we know, it says so.
 */
export function CallNumber({ country: home }: { country: string | null }) {
  const id = useId();
  const [country, setCountry] = useState(home ?? "");
  const all = useMemo(countries, []);
  const number = emergencyNumber(country || null);
  const name = all.find(({ code }) => code === country)?.name ?? country;
  return (
    <Card className="flex flex-col items-start gap-3">
      <Heading level={2} className="!text-xl">
        {t("en", "emergency.call.title")}
      </Heading>
      <div aria-live="polite" className="flex flex-col items-start gap-2">
        {number ? (
          <>
            <a href={`tel:${number}`} className={MAIN_LINK}>
              {t("en", "emergency.call", { number })}
            </a>
            <Text>{t("en", "emergency.call.in", { country: name })}</Text>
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
