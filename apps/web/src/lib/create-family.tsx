"use client";

import { type CopyKey, t } from "@familia/copy";
import { TEXT_LIMITS } from "@familia/domain";
import { familyProblem } from "@familia/sdk";
import { Text } from "@familia/ui-web";
import { type FormEvent, useState } from "react";

import { api } from "@/lib/api";
import { MAIN_BUTTON } from "@/lib/buttons";
import { useDraft } from "@/lib/drafts";
import { Field, type FieldProblem, findProblem, goToProblem } from "@/lib/field";
import { useNameAndAge } from "@/lib/name-and-age";
import { useRefocus } from "@/lib/refocus";
import { MINUTE, useSaving } from "@/lib/saving";
import { Settled } from "@/lib/settled";
import { whyNotSurelySaved } from "@/lib/why-failed";
import { whyNoFamily } from "@/lib/why-no-family";

const NAME = "family-name";
/** Of its draft, and for useSaving. */
export const NEW_FAMILY = "new-family";

/** Makes a family and its first link. */
export function CreateFamily({
  onCreated,
  unsure = "family.new.unsure",
}: {
  onCreated: (id: string) => void;
  /** What to do if no answer came. */
  unsure?: CopyKey;
}) {
  const [name, setName, forget] = useDraft(NEW_FAMILY, "");
  const { busy, begin, end, draftIdOfSame, endDraft, isHere, tell } = useSaving(NEW_FAMILY);
  const { agreed, box } = useNameAndAge(t("en", "family.new.whoSees"));
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLFormElement>();

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const found = findProblem([
      {
        id: NAME,
        label: t("en", "family.new.name"),
        value: name,
        limit: TEXT_LIMITS.familyName,
        needed: t("en", "family.new.noName"),
        isName: true,
      },
    ]);
    setProblem(found);
    if (found) return goToProblem(found);
    const accept = agreed();
    if (!accept || !begin()) return;
    let made = false;
    const wasOnline = navigator.onLine;
    try {
      const called = name.trim();
      const { id } = await api.createFamily(called, accept, draftIdOfSame(called, 60 * MINUTE));
      made = true;
      // The family's page has a button for it, if this fails.
      await api.createFamilyLink(id).catch(() => null);
      forget();
      if (isHere()) onCreated(id);
      else tell({ text: t("en", "left.family.created") });
    } catch (err) {
      const refused = await familyProblem(err);
      // It was made, and is over. The next try is about a new one.
      if (refused === "family_ended") endDraft();
      const why = refused
        ? await whyNoFamily(err, "")
        : whyNotSurelySaved(err, {
            wasOnline,
            failed: t("en", "family.new.failed"),
            unsure: t("en", unsure),
          });
      if (isHere()) {
        setError(why);
        refocus();
      } else {
        tell({
          failed: true,
          text: why,
          page: { href: "/family/new", name: t("en", "family.new.title") },
        });
      }
    } finally {
      end(made);
    }
  }

  return (
    <form
      ref={area}
      noValidate
      onSubmit={(e) => void onSubmit(e)}
      className="mt-6 flex flex-col gap-4"
    >
      <Field
        id={NAME}
        label={t("en", "family.new.name")}
        value={name}
        onChange={(text) => {
          setName(text);
          setProblem(null);
        }}
        problem={problem}
        autoComplete="off"
        disabled={busy}
      />
      <Settled className="flex flex-col gap-4">
        {box}
        <button type="submit" data-focus disabled={busy} className={MAIN_BUTTON}>
          {t("en", "family.new.create")}
        </button>
      </Settled>
      {error ? (
        <Text role="alert" emphasis="error" className="text-sm">
          {error}
        </Text>
      ) : null}
    </form>
  );
}
