"use client";

import { t } from "@familia/copy";
import { Card, Text } from "@familia/ui-web";

import { api } from "@/lib/api";
import { AskFirst } from "@/lib/ask-first";
import { dateInWords } from "@/lib/details-form";
import { fullName } from "@/lib/names";

import type { BlockedPerson } from "@familia/sdk";

/** Whom this person blocked, if anyone, and how to undo it. */
export function BlockedPeople({
  people,
  onUndone,
}: {
  people: BlockedPerson[];
  onUndone: (name: string) => void;
}) {
  return (
    // Closed, and the same for everyone: whoever looks at the screen learns nothing from it.
    <details className="mt-8">
      <summary className="min-h-11 cursor-pointer py-3 underline">
        {t("en", "blocked.title")}
      </summary>
      <Text emphasis="secondary" className="mt-2">
        {t("en", people.length > 0 ? "blocked.intro" : "blocked.nobody")}
      </Text>
      <ul className="mt-4 space-y-3">
        {people.map((person) => {
          const { userId, blockedAt } = person;
          const date = dateInWords(blockedAt);
          const known = fullName(person);
          const name = known || t("en", "blocked.someone", { date });
          return (
            <li key={userId}>
              <Card className="flex flex-col items-start gap-3 break-words [&>*]:max-w-full">
                <div>
                  <Text>
                    <strong>{name}</strong>
                  </Text>
                  {known ? (
                    <Text emphasis="secondary" className="text-sm">
                      {t("en", "blocked.on", { date })}
                    </Text>
                  ) : null}
                </div>
                <AskFirst
                  open={t("en", "blocked.undo")}
                  label={`${t("en", "blocked.undo")}: ${name}`}
                  title={t("en", "blocked.undo.title")}
                  yes={t("en", "blocked.undo")}
                  no={t("en", "blocked.keep")}
                  failed={t("en", "blocked.undo.failed")}
                  onYes={async () => {
                    await api.unblockPerson(userId);
                    onUndone(name);
                  }}
                >
                  <Text className="text-sm">{t("en", "blocked.undo.does")}</Text>
                </AskFirst>
              </Card>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
