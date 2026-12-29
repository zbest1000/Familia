"use client";

import { type CopyKey, t } from "@familia/copy";
import { GUARDIAN_STATEMENT, GuardianRelationship } from "@familia/domain";
import { guardianProblem, type TeenPreview } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { flushSync } from "react-dom";

import { api } from "@/lib/api";
import { MAIN_BUTTON, MAIN_LINK, SECOND_BUTTON } from "@/lib/buttons";
import { type FieldProblem, goToProblem, Labelled } from "@/lib/field";
import { LoadFailed } from "@/lib/load-failed";
import { fullName } from "@/lib/names";
import { NewPageLink } from "@/lib/new-page-link";
import { useRefocus } from "@/lib/refocus";
import { Settled } from "@/lib/settled";
import { GUARDIAN_PAGE } from "@/lib/teen/pages";
import { whyNotSurelySaved } from "@/lib/why-failed";

import type { useLinkToken } from "@/lib/link-token";

/** From a teen's link to having confirmed their account, for someone who is signed in. */
export function ConfirmTeen({
  link: { token, isCutOff, forget },
}: {
  link: ReturnType<typeof useLinkToken>;
}) {
  /** Whose account they have confirmed here. */
  const [done, setDone] = useState<string | null>(null);
  const [isOver, setIsOver] = useState(false);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  const drop = useCallback(() => {
    forget();
    setIsOver(true);
    refocus();
  }, [forget, refocus]);

  // Another link was opened since, in the same tab.
  if (token) {
    return (
      <div ref={area}>
        <Opened
          key={token}
          token={token}
          onOver={drop}
          onNotNow={() => {
            forget();
            window.location.assign("/home");
          }}
          onDone={(name) => {
            forget();
            setIsOver(false);
            setDone(name);
            refocus();
          }}
        />
      </div>
    );
  }
  // The page has not looked yet.
  if (typeof token === "undefined") {
    return (
      <Text emphasis="secondary" className="mt-4">
        {t("en", "state.loading")}
      </Text>
    );
  }
  return (
    <div ref={area} className="mt-6 flex flex-col items-start gap-4">
      {done && !isCutOff ? (
        <Text
          data-focus
          role="status"
          tabIndex={-1}
          className="max-w-full outline-none [overflow-wrap:anywhere]"
        >
          {t("en", "teen.confirm.done", { name: done })}
        </Text>
      ) : (
        <Text
          data-focus
          tabIndex={-1}
          role={isOver ? "alert" : undefined}
          emphasis={isOver ? "error" : "primary"}
          className="outline-none"
        >
          {t("en", isOver ? "teen.confirm.over" : "teen.confirm.noLink")}
        </Text>
      )}
      <NewPageLink href={GUARDIAN_PAGE} className={MAIN_LINK}>
        {t("en", done && !isCutOff ? "teen.confirm.done.go" : "teen.mine.title")}
      </NewPageLink>
    </div>
  );
}

function Opened({
  token,
  onOver,
  onNotNow,
  onDone,
}: {
  token: string;
  /** This link is of no use to them. */
  onOver: () => void;
  onNotNow: () => void;
  onDone: (name: string) => void;
}) {
  const [teen, setTeen] = useState<TeenPreview | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setTeen(await api.previewTeen(token));
    } catch (err) {
      if ((await guardianProblem(err)) === "link_over") onOver();
      else setFailed(true);
    }
  }, [token, onOver]);
  useEffect(() => void load(), [load]);

  if (failed) {
    return (
      <LoadFailed
        className="mt-6"
        message={t("en", "teen.confirm.loadFailed")}
        onRetry={() => void load()}
      />
    );
  }
  if (!teen) {
    return (
      <Text emphasis="secondary" className="mt-4">
        {t("en", "state.loading")}
      </Text>
    );
  }
  return (
    <>
      <Heading level={2} className="mt-6 [overflow-wrap:anywhere]">
        {t("en", "teen.confirm.who", { name: fullName(teen), age: teen.age })}
      </Heading>
      <Text className="mt-1">{t("en", "teen.confirm.asks")}</Text>
      <Card className="mt-6 space-y-2">
        <Heading level={3} className="!text-base">
          {t("en", "teen.confirm.youSee")}
        </Heading>
        <Text>{t("en", "teen.confirm.youSee.list")}</Text>
        <Text>{t("en", "teen.confirm.youSee.not")}</Text>
        <Heading level={3} className="!text-base pt-2">
          {t("en", "teen.confirm.theySee")}
        </Heading>
        <Text>{t("en", "teen.confirm.theySee.list")}</Text>
        <Text>{t("en", "teen.confirm.until")}</Text>
      </Card>
      <Confirm teen={teen} token={token} onOver={onOver} onNotNow={onNotNow} onDone={onDone} />
    </>
  );
}

const RELATIONSHIP = "relationship";
const STATEMENT = "statement";

function Confirm({
  teen,
  token,
  onOver,
  onNotNow,
  onDone,
}: {
  teen: TeenPreview;
  token: string;
  onOver: () => void;
  onNotNow: () => void;
  onDone: (name: string) => void;
}) {
  const name = fullName(teen);
  const [relationship, setRelationship] = useState<GuardianRelationship | "">("");
  const [ticked, setTicked] = useState(false);
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLFormElement>();

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const found: FieldProblem | null = !relationship
      ? { id: RELATIONSHIP, message: t("en", "teen.confirm.relationship.missing") }
      : !ticked
        ? { id: STATEMENT, message: t("en", "teen.confirm.statement.missing") }
        : null;
    flushSync(() => {
      setError(null);
      setProblem(found);
    });
    if (found) return goToProblem(found);
    if (!relationship) return;
    setBusy(true);
    const wasOnline = navigator.onLine;
    try {
      await api.confirmTeen({ token, relationship, statement: GUARDIAN_STATEMENT });
    } catch (err) {
      const why = await guardianProblem(err);
      if (why === "link_over") return onOver();
      setError(
        why === "text_changed"
          ? t("en", "teen.confirm.textChanged")
          : why === "too_many_teens"
            ? t("en", "teen.confirm.tooMany")
            : whyNotSurelySaved(err, {
                wasOnline,
                failed: t("en", "teen.confirm.failed"),
                unsure: t("en", "teen.confirm.unsure"),
              }),
      );
      setBusy(false);
      return refocus();
    }
    onDone(name);
  }

  const missing = problem?.id === STATEMENT ? problem.message : null;
  return (
    <Settled className="mt-6">
      <form
        ref={area}
        noValidate
        onSubmit={(e) => void onSubmit(e)}
        className="flex flex-col gap-4"
      >
        <Labelled id={RELATIONSHIP} label={t("en", "teen.confirm.relationship")} problem={problem}>
          {(box) => (
            <select
              {...box}
              value={relationship}
              onChange={(e) => {
                setRelationship(GuardianRelationship.safeParse(e.target.value).data ?? "");
                setProblem(null);
              }}
            >
              <option value="">{t("en", "teen.confirm.relationship.choose")}</option>
              {GuardianRelationship.options.map((one) => (
                <option key={one} value={one}>
                  {t("en", `teen.relationship.${one}` as CopyKey)}
                </option>
              ))}
            </select>
          )}
        </Labelled>
        <div>
          <label htmlFor={STATEMENT} className="flex min-h-11 items-start gap-3 py-2 font-medium">
            <input
              id={STATEMENT}
              type="checkbox"
              checked={ticked}
              onChange={(e) => {
                setTicked(e.target.checked);
                setProblem(null);
              }}
              aria-invalid={missing ? true : undefined}
              aria-describedby={missing ? `${STATEMENT}-problem` : undefined}
              className="mt-0.5 h-5 w-5 shrink-0"
            />
            <span className="min-w-0 [overflow-wrap:anywhere]">
              {t("en", "teen.confirm.statement", { name })}
            </span>
          </label>
          {missing ? (
            <Text id={`${STATEMENT}-problem`} role="alert" emphasis="error" className="text-sm">
              {missing}
            </Text>
          ) : null}
        </div>
        <Text emphasis="secondary" className="text-sm">
          {t("en", "teen.notReviewed")}
        </Text>
        <div className="flex flex-wrap items-end gap-3">
          <button type="submit" data-focus disabled={busy} className={MAIN_BUTTON}>
            {t("en", "teen.confirm.yes")}
          </button>
          <button type="button" disabled={busy} onClick={onNotNow} className={SECOND_BUTTON}>
            {t("en", "action.notNow")}
          </button>
        </div>
        {error ? (
          <Text role="alert" emphasis="error" className="text-sm">
            {error}
          </Text>
        ) : null}
      </form>
    </Settled>
  );
}
