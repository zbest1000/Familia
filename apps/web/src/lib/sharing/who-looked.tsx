"use client";

import { t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import { useState } from "react";

import { SECOND_BUTTON } from "@/lib/buttons";
import { useDates } from "@/lib/dates";
import { fullName } from "@/lib/names";
import { kindInWords } from "@/lib/sharing/words";

import type { SharingView } from "@familia/domain";

const AT_FIRST = 10;
/** As many as the API gives. */
const MOST = 100;

/** Who looked at which kind, and when. The same is in the activity log, without names. */
export function WhoLooked({ views }: { views: SharingView[] }) {
  const { moment } = useDates();
  const [all, setAll] = useState(false);
  return (
    <section aria-labelledby="looked" className="mt-8">
      <Heading level={2} id="looked" className="!text-xl">
        {t("en", "sharing.views")}
      </Heading>
      {views.length === 0 ? (
        <Text className="mt-2">{t("en", "sharing.views.none")}</Text>
      ) : (
        <Card className="mt-4">
          <ul className="flex flex-col gap-3">
            {views.slice(0, all ? MOST : AT_FIRST).map((view, i) => (
              <li key={i} className="break-words text-sm">
                {t("en", "sharing.views.one", {
                  name: view.firstName ? fullName(view) : t("en", "sharing.views.nobody"),
                  kind: kindInWords(view.kind),
                })}
                <Text emphasis="secondary" className="text-sm">
                  {moment(view.viewedAt)}
                </Text>
              </li>
            ))}
          </ul>
          {!all && views.length > AT_FIRST ? (
            <button type="button" onClick={() => setAll(true)} className={`mt-3 ${SECOND_BUTTON}`}>
              {t("en", "sharing.views.more")}
            </button>
          ) : null}
          {all && views.length >= MOST ? (
            <Text emphasis="secondary" className="mt-3 text-sm">
              {t("en", "sharing.views.most", { count: MOST })}
            </Text>
          ) : null}
        </Card>
      )}
    </section>
  );
}
