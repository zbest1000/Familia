// An answer has nowhere to keep what else a resource says. So whatever it says besides must be
// known to change nothing, or a person looks at it. The lists here say what is harmless, never
// what is not: an element that nobody thought of asks.

import type { MappingLoss } from "./losses.js";

export type Harmless = {
  /** Paths without the type of the resource and without numbers, with all that is in them. */
  fields: readonly string[];
  /** Other words for what we keep, in lower case. By the path of the concept or the unit. */
  names?: Readonly<Record<string, readonly string[] | undefined>>;
  /** Values that change nothing, such as one that is only more exact than what we keep. */
  isFine?: (path: string, value: unknown) => boolean;
};

/** Turns each loss that is not known to be harmless into one that needs a review. */
export function reviewOthers(
  losses: MappingLoss[],
  resource: { resourceType: string },
  { fields, names = {}, isFine = () => false }: Harmless,
): void {
  const known = new Map(Object.entries(names));
  const isHarmless = (path: string): boolean => {
    const field = path.replace(/\[\d+\]/g, "");
    if (fields.some((f) => field === f || field.startsWith(`${f}.`))) return true;
    // The version of a code that we know, and whether somebody picked it from a list.
    if (/\.coding\[\d+\]\.(version|userSelected)$/.test(path)) return true;
    const value = valueAt(resource, path);
    if (isFine(path, value)) return true;
    const concept = path.replace(/(\.coding\[\d+\])?\.(text|display)$/, "");
    return typeof value === "string" && Boolean(known.get(concept)?.includes(toName(value)));
  };
  for (const loss of losses) {
    const path = loss.path.slice(resource.resourceType.length + 1);
    if (["dropped", "changed"].includes(loss.kind) && !isHarmless(path)) loss.kind = "needs_review";
  }
}

/** A sign such as "?" stays, so that the name matches nothing. */
export const toName = (text: string) =>
  text
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/ \((disorder|finding|situation|person)\)$/, "") // SNOMED CT.
    .trim();

function valueAt(resource: object, path: string): unknown {
  return path
    .split(/[.[\]]+/)
    .filter(Boolean)
    .reduce<unknown>(
      (value, key) =>
        typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined,
      resource,
    );
}

/** Other spellings of the units that we read, by their UCUM code. */
export const UNIT_NAMES: Readonly<Record<string, readonly string[]>> = {
  cm: ["cm", "centimeter", "centimeters", "centimetre", "centimetres"],
  "[in_i]": ["[in_i]", "in", "in_i", "inch", "inches"],
  kg: ["kg", "kgs", "kilogram", "kilograms"],
  "[lb_av]": ["[lb_av]", "lb", "lb_av", "lbs", "pound", "pounds"],
  a: ["a", "y", "yr", "yrs", "year", "years"],
};
