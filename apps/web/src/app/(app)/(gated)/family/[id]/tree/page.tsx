"use client";

import { t } from "@familia/copy";
import { ageOn, familyTree } from "@familia/domain";
import { isNotFound, type Me, type TreePerson } from "@familia/sdk";
import { Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import { SECOND_LINK } from "@/lib/buttons";
import { Generations, People } from "@/lib/family-tree";
import { useInOrder } from "@/lib/in-order";
import { LoadFailed } from "@/lib/load-failed";
import { fullName } from "@/lib/names";
import { useOnReturn } from "@/lib/on-return";
import { todayHere } from "@/lib/records/dates";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { useSession } from "@/lib/session";

type Shown = { familyName: string; people: TreePerson[] };

/** Only a ready account has a birth date for sure, and RequireSession lets no other in here. */
const ageOf = (user: Me) =>
  user.accountState === "ready" ? ageOn(user.dateOfBirth.slice(0, 10), todayHere()) : null;

/** Null if this person is not in the family, or not any more. */
async function loadTree(id: string): Promise<Shown | null> {
  try {
    const [families, people] = await Promise.all([api.listFamilies(), api.familyTree(id)]);
    const family = families.find((one) => one.id === id);
    return family ? { familyName: family.name, people } : null;
  } catch (err) {
    if (isNotFound(err)) return null;
    throw err;
  }
}

export default function FamilyTreePage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useSession();
  /** Undefined while it loads. */
  const [shown, setShown] = useState<Shown | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLElement>();
  const ask = useInOrder();

  /** `quietly`: without an answer, what is shown stays. */
  const load = useCallback(
    async (quietly = false) => {
      const isNewest = ask();
      if (!quietly) setFailed(false);
      try {
        const found = await loadTree(id);
        if (!isNewest()) return;
        setFailed(false);
        setShown(found);
      } catch {
        if (!quietly) setFailed(true);
      }
    },
    [ask, id],
  );
  useEffect(() => void load(), [load]);
  useOnReturn(useCallback(() => void load(true), [load]));

  function onChanged(done: string | null, problem: string | null = null) {
    setSaid(done);
    setError(problem);
    refocus();
    // Not quietly: the tree would still say the old answer.
    void load();
  }

  return (
    <main ref={area} className="mx-auto max-w-3xl px-4 py-8">
      <Heading level={1}>{t("en", "familyTree.title")}</Heading>
      <Said>{said}</Said>
      <Said failed>{error}</Said>
      {failed ? (
        <LoadFailed
          className="mt-6"
          message={t("en", "familyTree.loadFailed")}
          onRetry={() => void load()}
        />
      ) : shown === undefined ? (
        <Text emphasis="secondary" className="mt-2">
          {t("en", "state.loading")}
        </Text>
      ) : shown === null ? (
        <>
          <Text className="mt-4">{t("en", "family.one.gone")}</Text>
          <Link href="/family" className={`mt-4 ${SECOND_LINK}`}>
            {t("en", "family.one.back")}
          </Link>
        </>
      ) : (
        <>
          <Text className="mt-2 break-words">
            {t("en", "familyTree.of", { name: shown.familyName })}
          </Text>
          <Text emphasis="secondary" className="mt-2">
            {t("en", "familyTree.intro")} {t("en", "familyTree.whoSees")}
          </Text>
          <Tree
            people={shown.people}
            me={{ name: fullName(user), age: ageOf(user) }}
            onChanged={onChanged}
          />
          <Link href={`/family/${id}`} className={`mt-8 ${SECOND_LINK}`}>
            {t("en", "familyTree.back")}
          </Link>
        </>
      )}
    </main>
  );
}

function Tree({
  people,
  me,
  onChanged,
}: {
  people: TreePerson[];
  me: { name: string; age: number | null };
  onChanged: (said: string | null, problem?: string) => void;
}) {
  const { generations, others, unplaced } = familyTree(people);
  return (
    <>
      <section aria-labelledby="tree" className="mt-8">
        <Heading level={2} id="tree" className="!text-xl">
          {t("en", "familyTree.tree")}
        </Heading>
        {people.length === 0 ? <Text className="mt-2">{t("en", "family.people.none")}</Text> : null}
        <ul className="mt-4">
          <Generations generations={generations} me={me} onChanged={onChanged} />
        </ul>
      </section>
      {others.length > 0 ? (
        <section aria-labelledby="others" className="mt-8">
          <Heading level={2} id="others" className="!text-xl">
            {t("en", "familyTree.others")}
          </Heading>
          <People people={others} labelledBy="others" onChanged={onChanged} />
        </section>
      ) : null}
      {unplaced.length > 0 ? (
        <section aria-labelledby="unplaced" className="mt-8">
          <Heading level={2} id="unplaced" className="!text-xl">
            {t("en", "familyTree.unplaced")}
          </Heading>
          <Text emphasis="secondary" className="mt-2">
            {t("en", "familyTree.unplaced.about")}
          </Text>
          <People people={unplaced} labelledBy="unplaced" onChanged={onChanged} />
        </section>
      ) : null}
    </>
  );
}
