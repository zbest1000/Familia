// What someone is to this person, and what that one said: on their page and in the tree.

import { t } from "@familia/copy";
import { isNotFound, mayHaveWorked } from "@familia/sdk";
import { useState } from "react";

import { api } from "../../lib/api";
import { whyNotSurelySaved } from "../../lib/why-failed";
import { Button } from "../../ui";

import type { Word } from "./parts";
import type { RelationshipAnswer } from "@familia/domain";

export const inWords = (type: RelationshipAnswer): string => t("en", `relationship.${type}`);

export const theySaid = (name: string, theirs: RelationshipAnswer): string =>
  t("en", "family.related.theySaid", { name, theirs: inWords(theirs) });

/** What to say after an answer was saved. An answer that is none puts nobody in the tree. */
export const savedAs = (name: string, type: RelationshipAnswer | null): string =>
  type && type !== "not_said" && type !== "not_sure"
    ? t("en", "familyTree.placed", { name, mine: inWords(type) })
    : t("en", "state.saved");

/** Why something about this person wasn't saved. */
export const whyNotOf = (err: unknown, name: string): string =>
  isNotFound(err)
    ? t("en", "family.person.gone", { name })
    : whyNotSurelySaved(err, {
        failed: t("en", "family.person.failed"),
        unsure: t("en", "privacy.withdraw.unsure"),
      });

/** One press for the answer that fits theirs. Nothing is saved without it. */
export function Confirm({
  userId,
  name,
  suggested,
  onDone,
}: {
  userId: string;
  name: string;
  suggested: RelationshipAnswer;
  /** What was said, or why not. The page then shows how it is. */
  onDone: (said: Omit<Word, "count">) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  async function onPress() {
    setBusy(true);
    try {
      await api.setRelationship(userId, { type: suggested });
      await onDone({ done: savedAs(name, suggested) });
    } catch (err) {
      await onDone({ problem: whyNotOf(err, name), isUnsure: mayHaveWorked(err) });
    }
    setBusy(false);
  }
  return (
    <Button
      look="second"
      label={t("en", "family.related.confirm", { name, mine: inWords(suggested) })}
      busy={busy}
      onPress={() => void onPress()}
    />
  );
}
