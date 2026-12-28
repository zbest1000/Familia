import { t } from "@familia/copy";
import { Card, Text } from "@familia/ui-web";
import Link from "next/link";

import { SECOND_LINK } from "@/lib/buttons";
import { CHECK_PAGE } from "@/lib/connect/pages";

import type { EmergencyCard } from "@familia/sdk";

/**
 * That records from elsewhere are missing on the card until they are checked. Also where the
 * card is changed: saving it there drops one that was on it for good, and that can be a severe
 * allergy.
 */
export function ToCheck({ total, chosen }: EmergencyCard["toCheck"]) {
  if (total === 0) return null;
  return (
    <Card className="mt-4 flex flex-col items-start gap-2">
      {chosen > 0 ? (
        <Text className="font-semibold">{t("en", "emergency.toCheck.chosen")}</Text>
      ) : null}
      <Text>
        {total === 1
          ? t("en", "emergency.toCheck.one")
          : t("en", "emergency.toCheck.many", { count: total })}
      </Text>
      <Link href={CHECK_PAGE} className={SECOND_LINK}>
        {t("en", total === 1 ? "connect.check.goOne" : "connect.check.go")}
      </Link>
    </Card>
  );
}
