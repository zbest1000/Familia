"use client";

import { t } from "@familia/copy";
import { RelationshipAnswer } from "@familia/domain";
import { isNotFound, type FamilyAnswers, type FamilyPerson } from "@familia/sdk";
import { Card, Text } from "@familia/ui-web";
import { type FormEvent, useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import { AskFirst } from "@/lib/ask-first";
import { Block } from "@/lib/block";
import { MAIN_BUTTON, SECOND_BUTTON } from "@/lib/buttons";
import { useDraft } from "@/lib/drafts";
import { Labelled } from "@/lib/field";
import { fullName } from "@/lib/names";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { Settled } from "@/lib/settled";
import { SharedFrom } from "@/lib/sharing/shared-from";
import { whyNotSaved } from "@/lib/why-failed";

export const ageInWords = (age: number) =>
  t("en", age === 1 ? "family.person.oneYear" : "family.person.age", { age });

/** Someone in the family, and what this person can do about them. */
export function Person({
  person,
  mine,
  isBlocked,
  onRemove,
  onBlocked,
  onAnswered,
}: {
  person: FamilyPerson;
  /** What they are to this person, if that was said. */
  mine: RelationshipAnswer | null;
  /** This person blocked them. */
  isBlocked: boolean;
  /** Only for whoever manages the family. */
  onRemove: (() => Promise<void>) | null;
  onBlocked: () => void;
  /** What the page shows of them may be out of date. */
  onAnswered: () => void;
}) {
  const { userId, firstName: name, age, state } = person;
  const isMember = state === "member";
  /** Without an age there is a block between the two, and nothing to say about each other. */
  const isOpen = isMember && age !== null;
  const [more, setMore] = useState(false);
  const [answers, setAnswers] = useState<FamilyAnswers | null>(null);
  const [answering, setAnswering] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  const load = useCallback(async () => {
    try {
      setAnswers(await api.familyAnswers(userId));
    } catch {
      // They may just have left. What is shown without it is still right.
    }
  }, [userId]);
  // To say what the other one answered, if this person hasn't yet.
  const isUnanswered = isOpen && mine === null;
  useEffect(() => {
    if (isUnanswered || (isOpen && more)) void load();
  }, [isUnanswered, isOpen, more, load]);

  function say(done: string | null, problem: string | null = null) {
    setSaid(done);
    setError(problem);
    refocus();
  }

  async function change(save: () => Promise<void>, done: string): Promise<boolean> {
    setBusy(true);
    let saved = false;
    try {
      await save();
      saved = true;
      say(done);
      await load();
    } catch (err) {
      const gone = isNotFound(err) ? t("en", "family.person.gone", { name }) : null;
      say(null, gone ?? whyNotSaved(err, t("en", "family.person.failed")));
      if (gone) onAnswered();
    }
    setBusy(false);
    return saved;
  }

  const suggested = mine === null ? answers?.suggested : null;
  const theirs = answers?.theirs;
  return (
    <Card className="break-words">
      <div ref={area} className="flex flex-col items-start gap-2 [&>*]:max-w-full">
        <div>
          <Text>
            <strong>{fullName(person)}</strong>
          </Text>
          {isMember ? null : (
            <Text emphasis="secondary" className="text-sm">
              {t("en", "family.person.left", { name })}
            </Text>
          )}
          {isMember && age !== null ? (
            <Text emphasis="secondary" className="text-sm">
              {ageInWords(age)}
            </Text>
          ) : null}
          {isOpen && mine && mine !== "not_said" ? (
            <Text emphasis="secondary" className="text-sm">
              {t("en", `relationship.${mine}`)}
            </Text>
          ) : null}
          {isBlocked ? (
            <Text emphasis="secondary" className="text-sm">
              {t("en", "family.person.blocked")}
            </Text>
          ) : null}
        </div>
        <Said className="">{said}</Said>
        <Said failed className="">
          {error}
        </Said>

        {isOpen && suggested && theirs && !answering ? (
          <Settled className="flex flex-col items-start gap-2 [&>*]:max-w-full">
            <Text className="text-sm">
              {t("en", "family.related.theySaid", {
                name,
                theirs: t("en", `relationship.${theirs}`),
              })}
            </Text>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void change(
                  () => api.setRelationship(userId, { type: suggested }),
                  t("en", "state.saved"),
                ).then((saved) => saved && onAnswered())
              }
              className={SECOND_BUTTON}
            >
              {t("en", "family.related.confirm", {
                name,
                mine: t("en", `relationship.${suggested}`),
              })}
            </button>
          </Settled>
        ) : null}

        {isOpen && answering && answers ? (
          <Related
            userId={userId}
            name={name}
            answers={answers}
            busy={busy}
            onSave={async (answer) => {
              const saved = await change(
                () => api.setRelationship(userId, answer),
                t("en", "state.saved"),
              );
              if (saved) {
                setAnswering(false);
                onAnswered();
              }
              return saved;
            }}
            onCancel={() => {
              setAnswering(false);
              refocus();
            }}
          />
        ) : (
          <button
            type="button"
            data-focus
            aria-expanded={more}
            aria-label={t("en", "family.person.moreAbout", { name })}
            onClick={() => setMore(!more)}
            className={SECOND_BUTTON}
          >
            {t("en", more ? "family.person.less" : "family.person.more")}
          </button>
        )}

        {more && !answering ? (
          <div className="flex w-full flex-col items-start gap-3 [&>*]:max-w-full">
            {isOpen ? <SharedFrom userId={userId} name={name} /> : null}
            {isOpen && answers ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    say(null);
                    setAnswering(true);
                  }}
                  className={SECOND_BUTTON}
                >
                  {t("en", "family.related", { name })}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const { muted } = answers;
                    void change(
                      () => api.setMuted(userId, !muted),
                      t("en", muted ? "family.mute.isOff" : "family.mute.isOn", { name }),
                    );
                  }}
                  className={SECOND_BUTTON}
                >
                  {t("en", answers.muted ? "family.mute.off" : "family.mute.on", { name })}
                </button>
              </>
            ) : null}
            {isBlocked ? null : <Block userId={userId} name={name} onBlocked={onBlocked} />}
            {onRemove && isMember ? (
              <AskFirst
                open={t("en", "family.remove")}
                label={t("en", "family.removeFor", { name })}
                title={t("en", "family.remove.title", { name })}
                yes={t("en", "family.remove")}
                no={t("en", "action.cancel")}
                failed={t("en", "family.remove.failed")}
                onYes={onRemove}
              >
                <Text className="text-sm">{t("en", "family.remove.does", { name })}</Text>
              </AskFirst>
            ) : null}
          </div>
        ) : null}
      </div>
    </Card>
  );
}

type Blood = "" | "yes" | "no";
type Answer = { type: RelationshipAnswer | null; biologicalLink: boolean | null };

/** What someone is to this person. All of it is optional, and can be taken back. */
export function Related({
  userId,
  name,
  answers,
  busy,
  onSave,
  onCancel,
}: {
  userId: string;
  name: string;
  answers: FamilyAnswers;
  busy: boolean;
  /** Whether it was saved. */
  onSave: (answer: Answer) => Promise<boolean>;
  onCancel: () => void;
}) {
  const { type, biologicalLink } = answers.mine;
  const blood: Blood = biologicalLink === null ? "" : biologicalLink ? "yes" : "no";
  const [draft, setDraft, forget] = useDraft<{ type: RelationshipAnswer | ""; blood: Blood }>(
    `related-${userId}`,
    { type: type ?? "", blood },
  );
  const [typeField, bloodField] = [`type-${userId}`, `blood-${userId}`];

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const saved = await onSave({
      type: draft.type || null,
      biologicalLink: draft.type && draft.blood ? draft.blood === "yes" : null,
    });
    if (saved) forget();
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="flex w-full flex-col gap-3">
      <Labelled id={typeField} label={t("en", "family.related", { name })} problem={null}>
        {(box) => (
          <select
            {...box}
            data-focus
            disabled={busy}
            value={draft.type}
            onChange={(e) =>
              setDraft({ ...draft, type: e.target.value as RelationshipAnswer | "" })
            }
          >
            <option value="">{t("en", "family.related.none")}</option>
            {RelationshipAnswer.options.map((option) => (
              <option key={option} value={option}>
                {t("en", `relationship.${option}`)}
              </option>
            ))}
          </select>
        )}
      </Labelled>
      <Text emphasis="secondary" className="text-sm">
        {t("en", "family.related.whoSees", { name })}
      </Text>
      {/* Never shown to the other person: it can reveal an adoption or a donor. */}
      <Labelled id={bloodField} label={t("en", "family.blood")} problem={null}>
        {(box) => (
          <select
            {...box}
            aria-describedby={`${bloodField}-hint`}
            disabled={busy || !draft.type}
            value={draft.type ? draft.blood : ""}
            onChange={(e) => setDraft({ ...draft, blood: e.target.value as Blood })}
          >
            <option value="">{t("en", "family.blood.notSaid")}</option>
            <option value="yes">{t("en", "family.blood.yes")}</option>
            <option value="no">{t("en", "family.blood.no")}</option>
          </select>
        )}
      </Labelled>
      <Text id={`${bloodField}-hint`} emphasis="secondary" className="text-sm">
        {t("en", "family.blood.hint")}
      </Text>
      <div className="flex flex-wrap items-end gap-3">
        <button type="submit" disabled={busy} className={MAIN_BUTTON}>
          {t("en", "action.save")}
        </button>
        <button type="button" disabled={busy} onClick={onCancel} className={SECOND_BUTTON}>
          {t("en", "action.cancel")}
        </button>
      </div>
    </form>
  );
}
