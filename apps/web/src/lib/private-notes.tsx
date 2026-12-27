"use client";

import { t } from "@familia/copy";
import { isNotFound } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { useState } from "react";

import { api } from "@/lib/api";
import { whyFailed } from "@/lib/why-failed";

export type Note = Awaited<ReturnType<typeof api.listNotes>>[number];

/** What this person once said about people they are not connected with. It names nobody. */
export function PrivateNotes({
  notes,
  onDone,
}: {
  notes: Note[];
  /** Why it could not be deleted, or else that it was. */
  onDone: (problem: string | null, done: string | null) => void;
}) {
  const [busy, setBusy] = useState(false);

  async function onDelete(id: string) {
    if (!confirm(t("en", "family.notes.deleteConfirm"))) return;
    setBusy(true);
    try {
      await api.deleteNote(id);
      onDone(null, t("en", "family.notes.deleted"));
    } catch (err) {
      // Deleted in another tab.
      if (isNotFound(err)) onDone(null, t("en", "family.notes.deleted"));
      else onDone(whyFailed(err, t("en", "family.notes.deleteFailed")), null);
    } finally {
      setBusy(false);
    }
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
                <button
                  disabled={busy}
                  onClick={() => void onDelete(id)}
                  aria-label={`${t("en", "family.notes.delete")}: ${said}, ${date}`}
                  className="rounded-md border border-zinc-300 px-3 py-2 text-sm"
                >
                  {t("en", "family.notes.delete")}
                </button>
              </Card>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
