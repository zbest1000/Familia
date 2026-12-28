"use client";

import { t } from "@familia/copy";
import { calendarDay, progressOn } from "@familia/domain";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useEffect, useState } from "react";

import { api } from "@/lib/api";
import { SECOND_LINK } from "@/lib/buttons";
import { useDates } from "@/lib/dates";

import { noonOf, progressInWords } from "./words";

/** On Home only if the person turned it on. Until then the API doesn't even send the date. */
export function PregnancyHomeCard() {
  const { day } = useDates();
  const [dueDate, setDueDate] = useState<string | null>(null);

  useEffect(() => {
    // Its own page says if it can't be loaded. Here nothing is said.
    api.pregnancyOnHome().then(
      (shown) => setDueDate(shown?.dueDate ?? null),
      () => undefined,
    );
  }, []);

  const progress = dueDate && progressOn(dueDate, calendarDay(new Date()));
  if (!progress) return null;
  return (
    <Card>
      <Heading level={2} className="!text-xl">
        {t("en", "pregnancy.title")}
      </Heading>
      <Text className="mt-1">
        <span className="block font-semibold">{progressInWords(progress)}</span>
        {t("en", "pregnancy.due", { date: day(noonOf(dueDate)) })}
      </Text>
      <Link href="/me/weeks" className={`mt-3 ${SECOND_LINK}`}>
        {t("en", "pregnancy.onHome.open")}
      </Link>
    </Card>
  );
}
