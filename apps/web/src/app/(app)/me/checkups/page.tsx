"use client";

import { type CopyKey, t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import { SECOND_BUTTON } from "@/lib/buttons";
import { CheckupCard, type OnChanged } from "@/lib/checkups/checkup-card";
import { AddForm } from "@/lib/checkups/forms";
import { SexualHealth } from "@/lib/checkups/sexual-health";
import { LoadFailed } from "@/lib/load-failed";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { whyFailed } from "@/lib/why-failed";

import type { Checkup, Checkups, CheckupStatus } from "@familia/domain";

const GROUPS: { title: CopyKey; has: CheckupStatus[] }[] = [
  { title: "checkups.group.due", has: ["overdue", "due"] },
  { title: "checkups.group.upcoming", has: ["upcoming"] },
  { title: "checkups.group.discuss", has: ["discuss"] },
  { title: "checkups.group.needsInfo", has: ["needs_info"] },
  { title: "checkups.group.upToDate", has: ["up_to_date"] },
  { title: "checkups.group.own", has: ["no_schedule"] },
];
const INTRO = {
  shown: null,
  not_reviewed: "checkups.noSuggestions",
  other_country: "checkups.otherCountry",
} as const;

/** What may be due, why, and when it was done last. Only the person sees it. */
export default function CheckupsPage() {
  const [all, setAll] = useState<Checkups | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [adds, setAdds] = useState(false);
  const { area, refocus } = useRefocus<HTMLDivElement>();
  const adding = useRefocus<HTMLDivElement>();

  const load = useCallback(async () => {
    setFailed(null);
    try {
      setAll(await api.getCheckups());
    } catch (err) {
      setFailed(whyFailed(err, t("en", "checkups.failed")));
    }
  }, []);
  useEffect(() => void load(), [load]);

  /** The card may stand somewhere else now, so the message is at the top, with the focus. */
  const onChanged: OnChanged = (checkups, text) => {
    setAll(checkups);
    setSaid(t("en", text));
    refocus();
  };
  const cards = (some: Checkup[]) => (
    <ul className="mt-3 flex flex-col gap-4">
      {some.map((checkup) => (
        <CheckupCard
          key={checkup.id}
          checkup={checkup}
          isUnreviewed={all?.hasUnreviewed ?? true}
          onChanged={onChanged}
        />
      ))}
    </ul>
  );
  /** What they don't need to see each time. */
  const folded = (title: CopyKey, some: Checkup[]) =>
    some.length === 0 ? null : (
      <details className="mt-6">
        <summary className="min-h-11 cursor-pointer py-2 text-lg font-medium">
          {t("en", title)} ({some.length})
        </summary>
        {cards(some)}
      </details>
    );
  const foldedParts = (some: Checkup[]) => (
    <>
      {folded(
        "checkups.group.notForYou",
        some.filter(({ status, isHidden }) => status === "not_applicable" && !isHidden),
      )}
      {folded(
        "checkups.group.hidden",
        some.filter(({ isHidden }) => isHidden),
      )}
    </>
  );

  if (failed) {
    return (
      <Page>
        <LoadFailed className="mt-6" message={failed} onRetry={() => void load()} />
      </Page>
    );
  }
  if (!all) {
    return (
      <Page>
        <Text className="mt-6">{t("en", "state.loading")}</Text>
      </Page>
    );
  }
  const others = all.checkups.filter(({ section }) => section !== "sexual");
  const sexual = all.checkups.filter(({ section }) => section === "sexual");
  const isOpen = ({ status, isHidden }: Checkup) => status !== "not_applicable" && !isHidden;
  const intro = INTRO[all.suggestions];

  return (
    <Page>
      <div ref={area}>
        <Said>{said}</Said>
      </div>
      <Card className="mt-4 flex flex-col gap-2">
        {intro ? <Text>{t("en", intro)}</Text> : null}
        {all.hasUnreviewed ? (
          <>
            <Text className="font-medium">{t("en", "checkups.notReviewed")}</Text>
            <Text>{t("en", "checkups.notReviewedMore")}</Text>
          </>
        ) : null}
        {intro ? null : (
          <>
            <Text>{t("en", "checkups.notAll")}</Text>
            <Text>
              {t("en", "checkups.answersHint")}{" "}
              <Link href="/me/health" className="inline-block min-h-11 py-2 underline">
                {t("en", "checkups.answersLink")}
              </Link>
            </Text>
          </>
        )}
        <Text>{t("en", "checkups.symptoms")}</Text>
      </Card>

      {GROUPS.map(({ title, has }) => {
        const some = others
          .filter((one) => isOpen(one) && has.includes(one.status))
          // The one that has waited longest comes first.
          .sort((a, b) => has.indexOf(a.status) - has.indexOf(b.status));
        const isDue = has.includes("due");
        if (some.length === 0 && !(isDue && all.suggestions === "shown")) return null;
        return (
          <section key={title} aria-label={t("en", title)} className="mt-8">
            <Heading level={2} className="!text-xl">
              {t("en", title)}
            </Heading>
            {some.length > 0 ? (
              cards(some)
            ) : (
              <Text className="mt-2">{t("en", "checkups.group.dueNone")}</Text>
            )}
          </section>
        );
      })}

      <div ref={adding.area} className="mt-8">
        {adds ? (
          <Card>
            <AddForm
              onSaved={(checkups) => {
                setAdds(false);
                onChanged(checkups, "checkups.add.saved");
              }}
              onCancel={() => {
                setAdds(false);
                adding.refocus();
              }}
            />
          </Card>
        ) : (
          <button
            type="button"
            data-focus
            onClick={() => {
              setAdds(true);
              adding.refocus();
            }}
            className={SECOND_BUTTON}
          >
            {t("en", "checkups.add.open")}
          </button>
        )}
      </div>
      {foldedParts(others)}

      <SexualHealth all={all} onChanged={setAll}>
        {cards(sexual.filter(isOpen))}
        {foldedParts(sexual)}
      </SexualHealth>
    </Page>
  );
}

const Page = ({ children }: { children: React.ReactNode }) => (
  <main className="mx-auto max-w-3xl px-4 py-8">
    <Heading level={1}>{t("en", "checkups.title")}</Heading>
    <Text emphasis="secondary" className="mt-1">
      {t("en", "checkups.subtitle")}
    </Text>
    {children}
  </main>
);
