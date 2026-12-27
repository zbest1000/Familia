"use client";

import { BLOCK_LIMITS, t } from "@familia/copy";
import { Text } from "@familia/ui-web";

import { api } from "@/lib/api";
import { AskFirst } from "@/lib/ask-first";

/**
 * Blocks a person. Whoever needs this may be in distress: it asks for no reason, says the
 * three limits that matter most, and keeps the others one tap away.
 */
export function Block({
  userId,
  name,
  onBlocked,
}: {
  userId: string;
  /** Their first name. */
  name: string;
  onBlocked: () => void;
}) {
  return (
    <AskFirst
      open={t("en", "block.open")}
      label={t("en", "block.openFor", { name })}
      title={t("en", "block.title", { name })}
      yes={t("en", "block.yes")}
      no={t("en", "action.cancel")}
      failed={t("en", "block.failed")}
      onYes={async () => {
        await api.blockPerson(userId);
        onBlocked();
      }}
      more={
        <details className="text-sm">
          <summary className="min-h-11 cursor-pointer py-3 underline">
            {t("en", "block.limits")}
          </summary>
          <div className="space-y-2">
            {BLOCK_LIMITS.map((limit) => (
              <Text key={limit}>{limit}</Text>
            ))}
          </div>
        </details>
      }
    >
      <Text className="text-sm">{t("en", "block.does", { name })}</Text>
      <ul className="list-disc space-y-1 pl-5 text-sm">
        <li>{t("en", "block.limit.gone", { name })}</li>
        <li>{t("en", "block.limit.manager")}</li>
        <li>{t("en", "block.limit.others")}</li>
      </ul>
    </AskFirst>
  );
}
