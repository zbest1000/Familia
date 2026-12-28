"use client";

import { t } from "@familia/copy";
import { type CycleEstimate, summarizeCycles } from "@familia/domain";
import { Card, Heading } from "@familia/ui-web";
import Link from "next/link";
import { useEffect, useState } from "react";

import { api } from "@/lib/api";
import { SECOND_LINK } from "@/lib/buttons";
import { EstimateWarning, PeriodEstimate } from "@/lib/cycle/estimates";
import { todayHere } from "@/lib/records/dates";

/**
 * On Home, for someone who turned that on. For everyone else there is nothing, also when it
 * can't be loaded: nobody should learn from Home that there is such a calendar.
 */
export function CycleCard() {
  const [shown, setShown] = useState<{ estimate: CycleEstimate | null } | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        if (!(await api.getCycleSettings()).showOnHome) return;
        const { on, days } = await api.getCycle();
        if (on) setShown(summarizeCycles(days, todayHere()));
      } catch {
        // The calendar itself says what is wrong.
      }
    })();
  }, []);

  if (!shown) return null;
  return (
    <Card>
      <Heading level={2} className="!text-xl">
        {t("en", "cycle.home.title")}
      </Heading>
      <div className="mt-1 space-y-2">
        <PeriodEstimate estimate={shown.estimate} />
        {shown.estimate ? <EstimateWarning /> : null}
      </div>
      <Link href="/cycle" className={`mt-3 ${SECOND_LINK}`}>
        {t("en", "cycle.home.open")}
      </Link>
    </Card>
  );
}
