"use client";

import { type CopyKey, t } from "@familia/copy";
import { type InsurancePlan, PLAN_PHOTO_TYPES, PLAN_SIDES, type PlanSide } from "@familia/domain";
import {
  changedSince,
  insurancePlanProblem,
  isNotFound,
  isTooLarge,
  savedAlready,
} from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { api } from "@/lib/api";
import { MAIN_BUTTON, SECOND_BUTTON } from "@/lib/buttons";
import { useDates } from "@/lib/dates";
import { useDraft } from "@/lib/drafts";
import { Field, type FieldProblem, findHalfFilled, goToProblem, Labelled } from "@/lib/field";
import {
  type Clash,
  formOf,
  labelOf,
  type Name,
  type PlanForm,
  problemOf,
  rebase,
  RELATIONS,
  saysTheSame,
  tooLarge,
  toSend,
  TYPES,
} from "@/lib/insurance/form";
import { cardPage, editPlanPage, NEW_PLAN, planKey, PLANS } from "@/lib/insurance/pages";
import { usePlan } from "@/lib/insurance/use-plan";
import { LoadFailed } from "@/lib/load-failed";
import { KindHead } from "@/lib/record-looks";
import { dateInWords } from "@/lib/records/dates";
import { useRefocus } from "@/lib/refocus";
import { useSaving } from "@/lib/saving";
import { whyNotSurelySaved } from "@/lib/why-failed";

/** What was typed, into what, and `updatedAt` of the plan that said that. */
type Draft = { form: PlanForm; base: PlanForm; since: string | null; clashes: Clash[] };

/** The documents that chosen files became, so that a second try doesn't upload them again. */
const uploaded = new WeakMap<File, string>();

export function NewPlan() {
  return (
    <Frame title="insurance.add">
      <PlanFields id="new" loaded={null} />
    </Frame>
  );
}

export function EditPlan({ id }: { id: string }) {
  const { loaded, retry } = usePlan(id);
  const [draft] = useDraft<Draft | null>(planKey(id), null);
  return (
    <Frame title="insurance.edit">
      {loaded.is === "here" || (loaded.is === "gone" && draft) ? (
        <PlanFields id={id} loaded={loaded.is === "here" ? loaded.plan : null} />
      ) : loaded.is === "failed" ? (
        <LoadFailed className="mt-6" message={t("en", "insurance.oneLoadFailed")} onRetry={retry} />
      ) : (
        <Text emphasis="secondary" className="mt-4">
          {t("en", loaded.is === "gone" ? "insurance.notFound" : "state.loading")}
        </Text>
      )}
    </Frame>
  );
}

function Frame({ title, children }: { title: CopyKey; children: ReactNode }) {
  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <KindHead kind="insurance">
        <Heading level={1}>{t("en", title)}</Heading>
      </KindHead>
      {children}
      <Link href={PLANS} className="mt-4 inline-flex min-h-11 items-center underline">
        {t("en", "insurance.all")}
      </Link>
    </main>
  );
}

/** `loaded` is null for a new plan, and for one that was removed while they typed. */
function PlanFields({ id, loaded }: { id: string; loaded: InsurancePlan | null }) {
  const isNew = id === "new";
  const router = useRouter();
  const [draft, setDraft, forget] = useDraft<Draft | null>(planKey(id), null);
  const { busy, begin, end, draftId, endDraft, isHere, tell } = useSaving(planKey(id));
  const [plan, setPlan] = useState(loaded);
  const isGone = !isNew && !plan;
  const saved = formOf(plan);
  const isOlder = !!draft && !!plan && draft.since !== plan.updatedAt;
  const caughtUp = draft && isOlder ? rebase(draft.form, draft.base, saved) : null;
  const form = caughtUp?.form ?? draft?.form ?? saved;
  const clashes = [...new Set([...(draft?.clashes ?? []), ...(caughtUp?.clashes ?? [])])];

  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const [outcome, setOutcome] = useState<string | null>(
    isGone
      ? t("en", "insurance.gone")
      : isOlder && !saysTheSame(form, saved)
        ? t("en", "insurance.changedElsewhere")
        : null,
  );
  const page = useRef<HTMLFormElement>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  // Then it was their own change, of which the answer was lost.
  const isSavedAlready = isOlder && saysTheSame(form, saved);
  useEffect(() => {
    if (isSavedAlready) forget();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `forget` is new each time
  }, [isSavedAlready]);

  function set(some: Partial<PlanForm>) {
    const next = { ...form, ...some };
    setProblem(null);
    if (!isGone && clashes.length === 0) setOutcome(null);
    if (!isGone && saysTheSame(next, saved)) return setDraft(null);
    setDraft({ form: next, base: saved, since: plan?.updatedAt ?? null, clashes });
  }
  const setText = (name: Name, value: string) => set({ texts: { ...form.texts, [name]: value } });

  /** The photo in the vault, without reading the numbers on it. */
  async function photoId(side: PlanSide): Promise<string | null> {
    const { id: savedId, file } = side === "front" ? form.photos.front : form.photos.back;
    if (!file) return savedId;
    const before = uploaded.get(file);
    if (before) return before;
    const { id: added } = await api.uploadDocument({
      ...{ file, kind: "insurance", title: t("en", `insurance.photo.title.${side}`) },
      ...{ sensitivity: "sensitive", read: "no" },
    });
    uploaded.set(file, added);
    return added;
  }

  /** The ID of the saved plan, or why it isn't saved. */
  async function save(): Promise<{ id: string } | { why: CopyKey }> {
    const ids = { front: await photoId("front"), back: await photoId("back") };
    const sent = toSend(form, ids, plan);
    try {
      if (!plan) {
        return await api.addInsurancePlan({
          ...sent,
          draftId: draftId(sent, { untilSaved: true }),
        });
      }
      return await api.updateInsurancePlan(id, { ...sent, ifUpdatedAt: plan.updatedAt });
    } catch (err) {
      if (await savedAlready(err)) {
        // The next try adds another one, now that they know.
        endDraft();
        return { why: "insurance.savedAlready" };
      }
      const now = (await changedSince(err)) as InsurancePlan | null;
      if (now) {
        // What was uploaded is what the plan may have by now.
        const mine: PlanForm = {
          ...form,
          photos: {
            front: { id: sent.frontPhotoId ?? null, file: null },
            back: { id: sent.backPhotoId ?? null, file: null },
          },
        };
        const next = rebase(mine, saved, formOf(now));
        const wantsMain = form.makeMain && !now.isPrimary;
        if (saysTheSame({ ...next.form, makeMain: wantsMain }, formOf(now))) return { id };
        setDraft({ form: mine, base: saved, since: plan?.updatedAt ?? null, clashes });
        setPlan(now);
        return { why: "insurance.changedElsewhere" };
      }
      if (plan && isNotFound(err)) {
        setDraft({ form, base: saved, since: plan.updatedAt, clashes: [] });
        setPlan(null);
        return { why: "insurance.gone" };
      }
      const known = await insurancePlanProblem(err);
      if (known === "too_many_entries") return { why: "insurance.tooMany" };
      if (known === "photo_not_found") return { why: "insurance.photo.gone" };
      throw err;
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const found = (page.current && findHalfFilled(page.current)) ?? problemOf(form);
    flushSync(() => setProblem(found));
    if (found) return goToProblem(found);
    const opener = document.activeElement;
    if (!begin()) return;
    const wasOnline = navigator.onLine;
    const failed = (here: string, left: CopyKey) => {
      if (isHere()) setOutcome(here);
      else {
        const href = isNew ? NEW_PLAN : editPlanPage(id);
        const name = t("en", "left.record.page");
        tell({ failed: true, text: t("en", left), page: { href, name } });
      }
      end(false);
      refocus(opener);
    };
    try {
      const result = await save();
      if ("why" in result) return failed(t("en", result.why), "left.record.failed");
      forget();
      end(true);
      tell({ text: t("en", "left.record.saved") });
      if (isHere()) router.replace(cardPage(result.id));
    } catch (err) {
      if (isTooLarge(err)) return failed(tooLarge(), "left.record.failed");
      const why = (no: CopyKey, unsure: CopyKey) =>
        whyNotSurelySaved(err, { wasOnline, failed: t("en", no), unsure: t("en", unsure) });
      const left = why("left.record.failed", "left.record.unsure");
      failed(
        why("form.failed", "form.unsure"),
        left === t("en", "left.record.unsure") ? "left.record.unsure" : "left.record.failed",
      );
    }
  }

  function onDiscard() {
    forget();
    endDraft();
    router.replace(plan ? cardPage(id) : PLANS);
  }

  const text = (name: Name, more: object = {}, hint?: CopyKey) => (
    <Field
      id={name}
      label={t("en", labelOf(name))}
      hint={hint && t("en", hint)}
      autoComplete="off"
      value={Reflect.get(form.texts, name) as string}
      onChange={(value) => setText(name, value)}
      problem={problem}
      {...more}
    />
  );
  const phone = (name: Name) => text(name, { type: "tel" });
  const isMain = !!plan?.isPrimary && form.texts.type === plan.type;
  return (
    <div ref={area}>
      <Text emphasis="secondary" className="mt-4">
        {t("en", "insurance.form.needed")}
      </Text>
      {/* noValidate: the browser would say what is missing in its own words. */}
      <form
        ref={page}
        noValidate
        onSubmit={(e) => void onSubmit(e)}
        className="mt-6 flex flex-col gap-4"
      >
        <fieldset disabled={busy} className="flex min-w-0 flex-col gap-4">
          <Part title="insurance.form.card">
            <Labelled id="type" label={t("en", "insurance.type")} problem={problem}>
              {(box) => (
                <select
                  {...box}
                  required
                  value={form.texts.type}
                  onChange={(e) => setText("type", e.target.value)}
                >
                  <option value="">{t("en", "insurance.type.choose")}</option>
                  {TYPES.map((type) => (
                    <option key={type} value={type}>
                      {t("en", `insurance.type.${type}`)}
                    </option>
                  ))}
                </select>
              )}
            </Labelled>
            {text("insurer", { required: true }, "insurance.insurer.hint")}
            {text("planName")}
            {text(
              "memberId",
              { spellCheck: false },
              plan?.memberIdUnreadable
                ? "insurance.memberId.unreadable"
                : "insurance.memberId.hint",
            )}
            {text("groupNumber", { spellCheck: false })}
            <Labelled
              id="relationToHolder"
              label={t("en", "insurance.relationToHolder")}
              problem={problem}
            >
              {(box) => (
                <select
                  {...box}
                  value={form.texts.relationToHolder}
                  onChange={(e) => setText("relationToHolder", e.target.value)}
                >
                  <option value="">{t("en", "form.notAnswered")}</option>
                  {RELATIONS.map((one) => (
                    <option key={one} value={one}>
                      {t("en", `insurance.holder.${one}`)}
                    </option>
                  ))}
                </select>
              )}
            </Labelled>
            {/* Also if they changed their mind, so that nothing is saved unseen. */}
            {!["", "self"].includes(form.texts.relationToHolder) || form.texts.holderName
              ? text("holderName")
              : null}
            {isMain ? (
              <Text emphasis="secondary">{t("en", "insurance.main.is")}</Text>
            ) : (
              <div>
                <label className="flex min-h-11 items-center gap-3">
                  <input
                    type="checkbox"
                    checked={form.makeMain}
                    aria-describedby="main-hint"
                    onChange={(e) => set({ makeMain: e.target.checked })}
                    className="h-5 w-5 shrink-0"
                  />
                  <span>{t("en", "insurance.main.label")}</span>
                </label>
                <Text id="main-hint" emphasis="secondary" className="text-sm">
                  {t("en", "insurance.main.hint")}
                </Text>
              </div>
            )}
          </Part>
          <Part title="insurance.form.photos" about="insurance.photos.hint">
            {PLAN_SIDES.map((side) => (
              <PhotoField
                key={side}
                side={side}
                photo={side === "front" ? form.photos.front : form.photos.back}
                problem={problem}
                onChange={(photo) => set({ photos: { ...form.photos, [side]: photo } })}
              />
            ))}
          </Part>
          <Part title="insurance.form.phones">
            {phone("memberPhone")}
            {phone("providerPhone")}
          </Part>
          <Part title="insurance.form.pharmacy">
            {text("rxBin", { spellCheck: false }, "insurance.rxBin.hint")}
            {text("rxPcn", { spellCheck: false }, "insurance.rxPcn.hint")}
            {phone("pharmacyPhone")}
          </Part>
          <Part title="insurance.form.dates">
            {text("startsOn", { type: "date", min: "1900-01-01", max: "2999-12-31" })}
            {text("endsOn", { type: "date", min: "1900-01-01", max: "2999-12-31" })}
          </Part>
          <Part title="insurance.form.costs" about="insurance.costs.about">
            {text("deductible", {}, "insurance.deductible.hint")}
            {text("outOfPocketMax", {}, "insurance.outOfPocketMax.hint")}
            {text("copays", { rows: 3 }, "insurance.copays.hint")}
          </Part>
        </fieldset>

        {outcome ? (
          <div role="alert">
            <Text emphasis="error" className="text-sm">
              {outcome}
            </Text>
            {clashes.length > 0 ? <Clashes names={clashes} saved={saved} /> : null}
          </div>
        ) : null}
        <button type="submit" data-focus disabled={busy} className={MAIN_BUTTON}>
          {t("en", busy ? "form.saving" : isGone ? "form.addAsNew" : "action.save")}
        </button>
        {draft ? (
          <button type="button" disabled={busy} onClick={onDiscard} className={SECOND_BUTTON}>
            {t("en", isGone ? "form.letGo" : "form.discard")}
          </button>
        ) : null}
      </form>
    </div>
  );
}

function Part({
  title,
  about,
  children,
}: {
  title: CopyKey;
  about?: CopyKey;
  children: ReactNode;
}) {
  return (
    <Card className="flex flex-col gap-5">
      <div>
        <Heading level={2} className="!text-xl">
          {t("en", title)}
        </Heading>
        {about ? (
          <Text emphasis="secondary" className="mt-1 text-sm">
            {t("en", about)}
          </Text>
        ) : null}
      </div>
      {children}
    </Card>
  );
}

/** What is saved in the fields that they changed too. Their own text is in the form. */
function Clashes({ names, saved }: { names: Clash[]; saved: PlanForm }) {
  const { locale } = useDates();
  function there(name: Clash): string {
    if (name === "front" || name === "back") {
      const photo = name === "front" ? saved.photos.front : saved.photos.back;
      return t("en", photo.id ? "insurance.photo.another" : "insurance.nothing");
    }
    const value = Reflect.get(saved.texts, name) as string;
    if (!value) return t("en", "insurance.nothing");
    if (name === "type") return t("en", `insurance.type.${value}` as CopyKey);
    if (name === "relationToHolder") return t("en", `insurance.holder.${value}` as CopyKey);
    if (name === "startsOn" || name === "endsOn") {
      return dateInWords(locale, { value, precision: "day" });
    }
    return value;
  }
  return (
    <>
      <Text className="mt-2 text-sm">{t("en", "insurance.changedElsewhere.both")}</Text>
      <ul className="mt-1 list-disc pl-5 text-sm [overflow-wrap:anywhere]">
        {names.map((name) => (
          <li key={name}>
            {t("en", "insurance.said", { label: t("en", labelOf(name)), value: there(name) })}
          </li>
        ))}
      </ul>
    </>
  );
}

type Photo = PlanForm["photos"]["front"];

function PhotoField({
  side,
  photo,
  problem,
  onChange,
}: {
  side: PlanSide;
  photo: Photo;
  problem: FieldProblem | null;
  onChange: (photo: Photo) => void;
}) {
  const { id: savedId, file } = photo;
  // The browser keeps the file in its own field, which is a new one after another page.
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!input.current || (input.current.files?.[0] ?? null) === file) return;
    const chosen = new DataTransfer();
    if (file) chosen.items.add(file);
    input.current.files = chosen.files;
  }, [file]);

  function onTakeOff() {
    onChange({ id: null, file: null });
    // The button goes away.
    input.current?.focus();
  }

  return (
    <div>
      <Labelled
        id={side}
        label={t("en", `insurance.photo.label.${side}`)}
        hint={savedId && !file ? t("en", "insurance.photo.saved") : undefined}
        problem={problem}
      >
        {({ className: _, ...box }) => (
          <input
            {...box}
            ref={input}
            type="file"
            accept={PLAN_PHOTO_TYPES.join(",")}
            onChange={(e) => onChange({ id: savedId, file: e.target.files?.[0] ?? null })}
            className="min-h-11 w-full min-w-0 py-2 text-sm"
          />
        )}
      </Labelled>
      {savedId || file ? (
        <button type="button" onClick={onTakeOff} className={`mt-2 ${SECOND_BUTTON}`}>
          {t("en", "insurance.photo.takeOff")}
          <span className="sr-only"> ({t("en", `insurance.photo.${side}`)})</span>
        </button>
      ) : null}
    </div>
  );
}
