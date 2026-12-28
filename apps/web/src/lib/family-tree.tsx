"use client";

import { t } from "@familia/copy";
import { answersClash, type FamilyTree, type RelationshipAnswer } from "@familia/domain";
import { isNotFound, type FamilyAnswers, type TreePerson } from "@familia/sdk";
import { Text } from "@familia/ui-web";
import Link from "next/link";
import { type ReactNode, useState } from "react";

import { api } from "@/lib/api";
import { SECOND_BUTTON, SECOND_LINK } from "@/lib/buttons";
import { ageInWords, Related } from "@/lib/family-person";
import { fullName } from "@/lib/names";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { Settled } from "@/lib/settled";
import { whyNotSaved } from "@/lib/why-failed";

/** From the page of a family. */
export function FamilyTreeLink({ familyId }: { familyId: string }) {
  return (
    <Link href={`/family/${familyId}/tree`} className={`mt-3 ${SECOND_LINK}`}>
      {t("en", "familyTree.open")}
    </Link>
  );
}

type OnChanged = (said: string | null, problem?: string) => void;
type Generation = FamilyTree<TreePerson>["generations"][number];

/** Sizes in px, so that names keep their room when someone makes the text larger. */
const PEOPLE = "mt-2 grid gap-3 sm:grid-cols-2";
const PERSON = "h-full break-words rounded-2xl border border-ink-200 bg-white p-[12px]";
/** A line down the side of the younger generations, and a short one to each. Decoration only. */
const YOUNGER =
  "relative ml-[4px] mt-4 border-l border-ink-300 pl-[12px] before:absolute before:left-0 before:top-[12px] before:h-px before:w-[8px] before:bg-ink-300 before:content-['']";

/**
 * The generations, each in the list of the one before it. Whose child someone is stays open: this
 * person said only what each of them is to themselves.
 */
export function Generations({
  generations: [first, ...younger],
  me,
  onChanged,
}: {
  generations: Generation[];
  me: { name: string; age: number | null };
  onChanged: OnChanged;
}) {
  if (!first) return null;
  return (
    <li>
      <div className="space-y-4">
        {first.isMine ? (
          <div className="rounded-2xl border-2 border-ink-900 bg-white p-[12px] sm:max-w-sm">
            <Text className="text-sm font-medium">{t("en", "familyTree.you")}</Text>
            <NameAndAge name={me.name} age={me.age} />
          </div>
        ) : null}
        {first.groups.map(({ group, people }) => (
          <div key={group}>
            <Text id={`tree-${group}`} className="font-medium">
              {t("en", `familyTree.group.${group}`)}
            </Text>
            <People people={people} labelledBy={`tree-${group}`} onChanged={onChanged} />
          </div>
        ))}
      </div>
      {younger.length > 0 ? (
        <ul className={YOUNGER}>
          <Generations generations={younger} me={me} onChanged={onChanged} />
        </ul>
      ) : null}
    </li>
  );
}

export function People({
  people,
  labelledBy,
  onChanged,
}: {
  people: TreePerson[];
  labelledBy: string;
  onChanged: OnChanged;
}) {
  return (
    <ul aria-labelledby={labelledBy} className={PEOPLE}>
      {people.map((person) => (
        <li key={person.userId}>
          <InTree person={person} onChanged={onChanged} />
        </li>
      ))}
    </ul>
  );
}

function NameAndAge({
  name,
  age,
  children,
}: {
  name: string;
  age: number | null;
  children?: ReactNode;
}) {
  return (
    <>
      <Text>
        <strong>{name}</strong>
      </Text>
      {age === null ? null : (
        <Text emphasis="secondary" className="text-sm">
          {ageInWords(age)}
        </Text>
      )}
      {children}
    </>
  );
}

/** One person, and the question what they are to this person. */
function InTree({ person, onChanged }: { person: TreePerson; onChanged: OnChanged }) {
  const { userId, firstName: name, age, mine, theirs, suggested } = person;
  const [answers, setAnswers] = useState<FamilyAnswers | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { area, refocus } = useRefocus<HTMLDivElement>();
  const isUnanswered = mine === null;
  const hasClash = answersClash(mine, suggested);

  /** Whether it worked. They may have left since the page was loaded: then the tree is out of date. */
  async function attempt(action: () => Promise<void>, failed: string): Promise<boolean> {
    setBusy(true);
    setError(null);
    let worked = false;
    try {
      await action();
      worked = true;
    } catch (err) {
      if (isNotFound(err)) onChanged(null, t("en", "family.person.gone", { name }));
      else {
        setError(whyNotSaved(err, failed));
        refocus();
      }
    }
    setBusy(false);
    return worked;
  }

  const open = () =>
    attempt(
      async () => {
        setAnswers(await api.familyAnswers(userId));
        refocus();
      },
      t("en", "familyTree.loadFailed"),
    );

  async function save(answer: {
    type: RelationshipAnswer | null;
    biologicalLink?: boolean | null;
  }) {
    const saved = await attempt(
      () => api.setRelationship(userId, answer),
      t("en", "family.person.failed"),
    );
    if (!saved) return false;
    setAnswers(null);
    const { type } = answer;
    onChanged(
      type && type !== "not_said" && type !== "not_sure"
        ? t("en", "familyTree.placed", { name, mine: t("en", `relationship.${type}`) })
        : t("en", "state.saved"),
    );
    return true;
  }

  return (
    <div ref={area} className={`flex flex-col items-start gap-2 [&>*]:max-w-full ${PERSON}`}>
      <div>
        <NameAndAge name={fullName(person)} age={age}>
          {isUnanswered ? null : (
            <Text emphasis="secondary" className="text-sm">
              {t("en", `relationship.${mine}`)}
            </Text>
          )}
        </NameAndAge>
      </div>
      <Said failed className="">
        {error}
      </Said>
      {answers ? (
        <Related
          userId={userId}
          name={name}
          answers={answers}
          busy={busy}
          onSave={save}
          onCancel={() => {
            setAnswers(null);
            refocus();
          }}
        />
      ) : (
        <>
          {theirs && suggested && (isUnanswered || hasClash) ? (
            <Text className="text-sm">
              {t("en", "family.related.theySaid", {
                name,
                theirs: t("en", `relationship.${theirs}`),
              })}{" "}
              {hasClash ? t("en", "familyTree.clash") : null}
            </Text>
          ) : null}
          {suggested && isUnanswered ? (
            <Settled className="max-w-full">
              <button
                type="button"
                disabled={busy}
                onClick={() => void save({ type: suggested })}
                className={SECOND_BUTTON}
              >
                {t("en", "family.related.confirm", {
                  name,
                  mine: t("en", `relationship.${suggested}`),
                })}
              </button>
            </Settled>
          ) : null}
          <button
            type="button"
            data-focus
            disabled={busy}
            onClick={() => void open()}
            aria-label={isUnanswered ? undefined : t("en", "familyTree.changeFor", { name })}
            className={SECOND_BUTTON}
          >
            {isUnanswered ? t("en", "family.related", { name }) : t("en", "familyTree.change")}
          </button>
        </>
      )}
    </div>
  );
}
