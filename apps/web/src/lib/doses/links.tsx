"use client";

import { t } from "@familia/copy";
import { needsRefillSoon } from "@familia/domain";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";

import { SECOND_LINK } from "@/lib/buttons";
import { useToday } from "@/lib/doses/use-doses";
import { LinkList } from "@/lib/link-list";

/** On the Records page. */
export const DosesLink = () => (
  <LinkList items={[{ href: "/records/doses", name: "doses.title", about: "doses.about" }]} />
);

/** On the page of a medication that they take now. */
export const DoseTimesLink = ({ id }: { id: string }) => (
  <Link href={`/records/doses/${id}`} className="mt-4 inline-flex min-h-11 items-center underline">
    {t("en", "doses.set.title")}
  </Link>
);

/**
 * On Home, for whoever has dose times or a refill coming. Only how many: others can see that
 * page. If it can't be loaded, nothing is said, and Records still leads there.
 */
export function DosesCard() {
  // Loaded again when they come back: a phone may show Home since yesterday.
  const { loaded: day, failed } = useToday();
  if (!day || failed) return null;
  const isRefillSoon = day.medications.some(needsRefillSoon);
  if (day.doses.length === 0 && !isRefillSoon) return null;
  const left = day.doses.filter(({ state }) => state === "open").length;
  return (
    <Card>
      <Heading level={2} className="!text-xl">
        {t("en", "doses.title")}
      </Heading>
      {day.doses.length > 0 ? (
        <Text className="mt-1">
          {left > 0 ? t("en", "doses.home.left", { count: left }) : t("en", "doses.home.none")}
        </Text>
      ) : null}
      {isRefillSoon ? <Text className="mt-1">{t("en", "doses.home.refill")}</Text> : null}
      <Link href="/records/doses" className={`mt-3 ${SECOND_LINK}`}>
        {t("en", "doses.home.open")}
      </Link>
    </Card>
  );
}
