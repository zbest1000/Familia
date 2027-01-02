import { t } from "@familia/copy";
import { isNotFound } from "@familia/sdk";

import { api } from "../../lib/api";
import { whyOf } from "../../lib/family/family";
import { useDates } from "../../lib/me/dates";
import { Part, Row, Rows, Text } from "../../ui";
import { AskFirst } from "../me/parts";

import type { Word } from "./parts";

export type PrivateNote = Awaited<ReturnType<typeof api.listNotes>>[number];

/** What this person said about people before there were families. It names nobody. */
export function PrivateNotes({
  notes,
  onDone,
}: {
  notes: PrivateNote[];
  onDone: (said: Omit<Word, "count">) => Promise<void>;
}) {
  const { day } = useDates();
  return (
    <Part title={t("en", "family.notes.title")}>
      <Text emphasis="secondary">{t("en", "family.notes.intro")}</Text>
      <Rows>
        {notes.map(({ id, type, biologicalLink, createdAt }) => {
          const said = t("en", `relationship.${type}`);
          const date = day(createdAt);
          return (
            <Row
              key={id}
              title={said}
              note={[
                t("en", "family.notes.date", { date }),
                ...(biologicalLink ? [t("en", "family.youSaidByBlood")] : []),
              ]}
              beside={
                <AskFirst
                  compact
                  opener="quiet"
                  open={t("en", "family.notes.delete")}
                  label={`${t("en", "family.notes.delete")}: ${said}, ${date}`}
                  title={t("en", "family.notes.deleteTitle")}
                  text={t("en", "family.notes.deleteDoes")}
                  yes={t("en", "family.notes.delete")}
                  no={t("en", "family.notes.keep")}
                  why={whyOf(t("en", "family.notes.deleteFailed"))}
                  onYes={async () => {
                    try {
                      await api.deleteNote(id);
                    } catch (err) {
                      // Or it was deleted on another device.
                      if (!isNotFound(err)) throw err;
                    }
                    await onDone({ done: t("en", "family.notes.deleted") });
                  }}
                />
              }
            />
          );
        })}
      </Rows>
    </Part>
  );
}
