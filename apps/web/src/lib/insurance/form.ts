// What the form for an insurance plan holds, and what becomes of it. Without any page.

import { type CopyKey, t } from "@familia/copy";
import {
  endsBeforeStart,
  type InsurancePlan,
  PLAN_LIMITS,
  PLAN_PHOTO_TYPES,
  PLAN_SIDES,
  type RelationToHolder,
  type PlanSide,
  type PlanType,
} from "@familia/domain";
import { type InsurancePlanInput, MAX_DOCUMENT_BYTES } from "@familia/sdk";

import { type FieldProblem, findProblem } from "@/lib/field";

export const TYPES = ["medical", "dental", "vision", "pharmacy", "other"] as const;
export const RELATIONS = ["self", "spouse", "child", "other"] as const;

/** The texts, in the order of the page. */
const TEXTS = [
  ...["insurer", "planName", "memberId", "groupNumber", "holderName"],
  ...["memberPhone", "providerPhone", "rxBin", "rxPcn", "pharmacyPhone"],
  ...["startsOn", "endsOn", "deductible", "outOfPocketMax", "copays"],
] as (keyof typeof PLAN_LIMITS | "startsOn" | "endsOn")[];
const NAMES = ["type", "relationToHolder", ...TEXTS] as const;
export type Name = (typeof NAMES)[number];

/** A photo that is saved already, or one that they chose now, or none. */
type Photo = { id: string | null; file: File | null };

export type PlanForm = {
  texts: Record<Name, string>;
  photos: Record<PlanSide, Photo>;
  /** They want it to be the main one of its kind. Not whether it is. */
  makeMain: boolean;
};

export const photoIdOf = (plan: InsurancePlan, side: PlanSide) =>
  side === "front" ? plan.frontPhotoId : plan.backPhotoId;

export function formOf(plan: InsurancePlan | null): PlanForm {
  const photo = (side: PlanSide): Photo => ({ id: plan && photoIdOf(plan, side), file: null });
  return {
    texts: Object.fromEntries(
      NAMES.map((name) => [name, (plan && (Reflect.get(plan, name) as string | null)) ?? ""]),
    ) as PlanForm["texts"],
    photos: { front: photo("front"), back: photo("back") },
    makeMain: false,
  };
}

/**
 * `ids`: of the photos, after the new ones were uploaded. `plan`: the one that this changes. If
 * nobody can read its member ID, the field was empty from the start, and sending that would
 * delete what is saved.
 */
export function toSend(
  form: PlanForm,
  ids: Record<PlanSide, string | null>,
  plan: Pick<InsurancePlan, "memberIdUnreadable"> | null,
): InsurancePlanInput & { type: PlanType } {
  const { type, relationToHolder, insurer, ...others } = form.texts;
  const texts = Object.fromEntries(
    Object.entries(others)
      .map(([name, value]) => [name, value.trim() || null] as const)
      .filter(([name, value]) => !(plan?.memberIdUnreadable && name === "memberId" && !value)),
  );
  return {
    ...texts,
    type: type as PlanType,
    insurer: insurer.trim(),
    relationToHolder: (relationToHolder as RelationToHolder) || null,
    frontPhotoId: ids.front,
    backPhotoId: ids.back,
    ...(form.makeMain && { isPrimary: true as const }),
  };
}

const isSamePhoto = (a: Photo, b: Photo) => a.id === b.id && a.file === b.file;

export function saysTheSame(a: PlanForm, b: PlanForm): boolean {
  return (
    a.makeMain === b.makeMain &&
    NAMES.every(
      (name) => Reflect.get(a.texts, name).trim() === Reflect.get(b.texts, name).trim(),
    ) &&
    PLAN_SIDES.every((side) =>
      isSamePhoto(Reflect.get(a.photos, side), Reflect.get(b.photos, side)),
    )
  );
}

/** What was changed both here and somewhere else, and is different: theirs stays in the form. */
export type Clash = Name | PlanSide;

/**
 * The plan was changed somewhere else since `base`, and now says `saved`. What they changed
 * stays, and the rest is what is saved now.
 */
export function rebase(
  form: PlanForm,
  base: PlanForm,
  saved: PlanForm,
): { form: PlanForm; clashes: Clash[] } {
  const clashes: Clash[] = [];
  function pick<T>(name: Clash, [mine, before, now]: T[], isSame: (a: T, b: T) => boolean): T {
    const [a, b, c] = [mine as T, before as T, now as T];
    if (isSame(a, b)) return c;
    if (!isSame(b, c) && !isSame(a, c)) clashes.push(name);
    return a;
  }
  const texts = NAMES.map((name) => {
    const all = [form, base, saved].map((one) => Reflect.get(one.texts, name) as string);
    return [name, pick(name, all, (a, b) => a.trim() === b.trim())];
  });
  const [front, back] = PLAN_SIDES.map((side) => {
    const all = [form, base, saved].map((one) => Reflect.get(one.photos, side) as Photo);
    return pick(side, all, isSamePhoto);
  }) as [Photo, Photo];
  const merged = {
    texts: Object.fromEntries(texts) as PlanForm["texts"],
    ...{ photos: { front, back }, makeMain: form.makeMain },
  };
  return { form: merged, clashes };
}

export const labelOf = (name: Clash): CopyKey =>
  name === "front" || name === "back" ? `insurance.photo.${name}` : `insurance.${name}`;

export const tooLarge = () =>
  t("en", "vault.tooLarge", { megabytes: String(MAX_DOCUMENT_BYTES / 1024 / 1024) });

/** The first thing that the API would refuse. The IDs of the fields are their names. */
export function problemOf({ texts, photos }: PlanForm): FieldProblem | null {
  if (!texts.type) return { id: "type", message: t("en", "insurance.type.needed") };
  for (const name of TEXTS) {
    const value = Reflect.get(texts, name) as string;
    if (name === "startsOn" || name === "endsOn") {
      // As the browser gives it: whole, or nothing.
      if (value && !(value >= "1900" && value < "3000")) {
        return { id: name, message: t("en", "insurance.date.early") };
      }
      continue;
    }
    const limit = Reflect.get(PLAN_LIMITS, name) as number;
    const needed = name === "insurer" && { needed: t("en", "insurance.insurer.needed") };
    const found = findProblem([
      { id: name, label: t("en", labelOf(name)), value, limit, ...needed },
    ]);
    if (found) return found;
  }
  if (endsBeforeStart(texts)) {
    return { id: "endsOn", message: t("en", "insurance.endsBeforeStart") };
  }
  for (const side of PLAN_SIDES) {
    const { file } = side === "front" ? photos.front : photos.back;
    if (file && !(PLAN_PHOTO_TYPES as readonly string[]).includes(file.type)) {
      return { id: side, message: t("en", "insurance.photo.wrongType") };
    }
    if (file && file.size > MAX_DOCUMENT_BYTES) return { id: side, message: tooLarge() };
  }
  return null;
}
