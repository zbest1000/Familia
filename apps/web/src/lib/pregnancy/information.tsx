import { type CopyKey, t } from "@familia/copy";
import {
  COMMONLY_OFFERED,
  isAround,
  PREGNANCY_WARNING_SIGNS,
  type PregnancyProgress,
  type Trimester,
} from "@familia/domain";
import { Card, Heading, Text } from "@familia/ui-web";

import type { ReactNode } from "react";

/** For everyone, always the same, whatever the person answered: the app doesn't judge answers. */
export function IfSomethingWorriesYou() {
  return <Text className="rounded-2xl bg-ink-50 p-4">{t("en", "pregnancy.worry")}</Text>;
}

/** Around medical content. Only for the test version: no doctor has reviewed it yet. */
function Unreviewed({ children, source }: { children: ReactNode; source?: CopyKey }) {
  return (
    <>
      <Text className="mt-2 text-sm font-medium">{t("en", "pregnancy.info.notReviewed")}</Text>
      {children}
      {source ? (
        <Text emphasis="secondary" className="mt-3 text-sm">
          {t("en", "pregnancy.info.source", { source: t("en", source) })}
        </Text>
      ) : null}
    </>
  );
}

/** Beside the question about movement. It never depends on the answer. */
export function AboutMovement() {
  return (
    <Unreviewed source="pregnancy.source.signs">
      <Text className="mt-1 text-sm">{t("en", "pregnancy.info.movement")}</Text>
    </Unreviewed>
  );
}

/** Not flex: that takes away the triangle that shows whether it is open. */
const SUMMARY = "min-h-11 cursor-pointer py-3 text-xl font-medium underline";

/**
 * `closed`: once nothing is followed any more. `isOver`: without the signs of a pregnancy that
 * goes on. Only if the person said that it ended: who just stops here may still be pregnant.
 */
export function WarningSigns({
  closed = false,
  isOver = false,
}: {
  closed?: boolean;
  isOver?: boolean;
}) {
  const signs = PREGNANCY_WARNING_SIGNS.filter(({ when }) => !isOver || when !== "during");
  const list = (
    <Unreviewed source="pregnancy.source.signs">
      <Text className="mt-2">{t("en", "pregnancy.signs.about")}</Text>
      <ul className="mt-3 list-disc space-y-1 pl-6">
        {signs.map(({ id }) => (
          <li key={id}>{t("en", `pregnancy.sign.${id}`)}</li>
        ))}
      </ul>
      <Text className="mt-3">{t("en", "pregnancy.signs.notAll")}</Text>
      <Text className="mt-1">{t("en", "pregnancy.signs.after")}</Text>
      <Text emphasis="secondary" className="mt-3 text-sm">
        {t("en", "pregnancy.info.general")}
      </Text>
    </Unreviewed>
  );
  if (!closed) {
    return (
      <Card>
        <Heading level={2}>{t("en", "pregnancy.signs.title")}</Heading>
        {list}
      </Card>
    );
  }
  // Closed, so that it is there and nobody has to read it.
  return (
    <Card>
      <details>
        <summary className={SUMMARY}>{t("en", "pregnancy.signs.title")}</summary>
        {list}
      </details>
    </Card>
  );
}

const PARTS: { trimester: Trimester | null; title: CopyKey }[] = [
  { trimester: null, title: "pregnancy.offered.anyTime" },
  { trimester: 1, title: "pregnancy.trimester.1" },
  { trimester: 2, title: "pregnancy.trimester.2" },
  { trimester: 3, title: "pregnancy.trimester.3" },
];

type Item = (typeof COMMONLY_OFFERED)[number];

function when({ fromWeek, toWeek }: Item): string {
  return fromWeek === 0
    ? t("en", "pregnancy.offered.upTo", { to: toWeek })
    : t("en", "pregnancy.offered.weeks", { from: fromWeek, to: toWeek });
}

/** Whether a part is open from the start: the one they are in, and one with something for now. */
function isForNow(trimester: Trimester | null, progress: PregnancyProgress | null): boolean {
  if (trimester === null) return true;
  if (!progress) return false;
  return (
    trimester === progress.trimester ||
    COMMONLY_OFFERED.some((item) => item.trimester === trimester && isAround(item, progress.weeks))
  );
}

/** What is commonly offered in each part of pregnancy, each with its source. */
export function CommonlyOffered({ progress }: { progress: PregnancyProgress | null }) {
  return (
    <Card>
      <Heading level={2}>{t("en", "pregnancy.offered.title")}</Heading>
      <Unreviewed>
        <Text className="mt-2">{t("en", "pregnancy.info.general")}</Text>
        {PARTS.map(({ trimester, title }) => (
          <details
            key={title}
            open={isForNow(trimester, progress)}
            className="mt-3 border-t border-ink-200 pt-2"
          >
            <summary className={SUMMARY}>{t("en", title)}</summary>
            <ul className="mt-1 space-y-4">
              {COMMONLY_OFFERED.filter((item) => item.trimester === trimester).map((item) => (
                <li key={item.id}>
                  <Text className="font-semibold">{t("en", `pregnancy.offered.${item.id}`)}</Text>
                  {trimester === null ? null : (
                    <Text className="text-sm">
                      {when(item)}
                      {progress && isAround(item, progress.weeks) ? (
                        <span className="ml-2 inline-block rounded-full bg-ink-100 px-3 py-0.5">
                          {t("en", "pregnancy.offered.now")}
                        </span>
                      ) : null}
                    </Text>
                  )}
                  <Text>{t("en", `pregnancy.offered.${item.id}.about`)}</Text>
                  <Text emphasis="secondary" className="text-sm">
                    {t("en", "pregnancy.info.source", {
                      source: t("en", `pregnancy.offered.${item.id}.source`),
                    })}
                  </Text>
                </li>
              ))}
            </ul>
          </details>
        ))}
      </Unreviewed>
    </Card>
  );
}
