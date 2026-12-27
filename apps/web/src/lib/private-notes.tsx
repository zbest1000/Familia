"use client";

import { t } from "@familia/copy";
import { isNotFound } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";

import { api } from "@/lib/api";
import { AskFirst } from "@/lib/ask-first";

export type Note = Awaited<ReturnType<typeof api.listNotes>>[number];

/** What this person once said about people they are not connected with. It names nobody. */
export function PrivateNotes({
  notes,
  onDone,
}: {
  notes: Note[];
  onDone: (problem: null, done: string) => void;
}) {
  async function onDelete(id: string) {
    try {
      await api.deleteNote(id);
    } catch (err) {
      // Or it was deleted in another tab.
      if (!isNotFound(err)) throw err;
    }
    onDone(null, t("en", "family.notes.deleted"));
  }

  return (
    <section aria-labelledby="notes" className="mt-8">
      <Heading level={2} id="notes" className="!text-xl">
        {t("en", "family.notes.title")}
      </Heading>
      <Text emphasis="secondary" className="mt-2">
        {t("en", "family.notes.intro")}
      </Text>
      <ul className="mt-4 space-y-3">
        {notes.map(({ id, type, biologicalLink, createdAt }) => {
          const said = t("en", `relationship.${type}`);
          const date = new Date(createdAt).toLocaleDateString("en-US", { dateStyle: "long" });
          return (
            <li key={id}>
              <Card className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <Text>
                    <strong>{said}</strong>
                  </Text>
                  <Text emphasis="secondary" className="text-sm">
                    {t("en", "family.notes.date", { date })}
                  </Text>
                  {biologicalLink ? (
                    <Text emphasis="secondary" className="text-sm">
                      {t("en", "family.youSaidByBlood")}
                    </Text>
                  ) : null}
                </div>
                <AskFirst
                  open={t("en", "family.notes.delete")}
                  label={`${t("en", "family.notes.delete")}: ${said}, ${date}`}
                  title={t("en", "family.notes.deleteTitle")}
                  yes={t("en", "family.notes.delete")}
                  no={t("en", "family.notes.keep")}
                  failed={t("en", "family.notes.deleteFailed")}
                  onYes={() => onDelete(id)}
                >
                  <Text className="text-sm">{t("en", "family.notes.deleteDoes")}</Text>
                </AskFirst>
              </Card>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
