// The form for someone on the care team: what stands in it, what is wrong with it, and what is
// sent.

import { t } from "@familia/copy";
import { CARE_TEAM_LIMITS, webAddress } from "@familia/domain";

import { type FieldProblem, findProblem } from "@/lib/field";

import type { CopyKey } from "@familia/copy";
import type { CareTeamFields, CareTeamMember } from "@familia/domain";

type Name = keyof typeof CARE_TEAM_LIMITS;
type FormField = {
  name: Name;
  label: CopyKey;
  hint?: CopyKey;
  /** What to say if it is empty. Without this, it may be. */
  needed?: CopyKey;
  /** For a text of several lines. */
  rows?: number;
  /** Which keys a phone shows. */
  inputMode?: "tel" | "url";
};

export const FIELDS: FormField[] = [
  { name: "name", label: "careTeam.name", needed: "careTeam.name.needed" },
  { name: "role", label: "careTeam.role", hint: "careTeam.role.hint" },
  { name: "phone", label: "careTeam.phone", inputMode: "tel" },
  { name: "practice", label: "careTeam.practice" },
  { name: "address", label: "careTeam.address" },
  {
    ...{ name: "portalUrl", label: "careTeam.portalUrl", hint: "careTeam.portalUrl.hint" },
    inputMode: "url",
  },
  { name: "notes", label: "field.notes", rows: 3 },
];

/** Every field is empty until the person fills it in. */
export type Form = Record<Name, string> & { isPrimary: boolean };

const EMPTY: Form = {
  name: "",
  role: "",
  practice: "",
  phone: "",
  address: "",
  portalUrl: "",
  notes: "",
  isPrimary: false,
};

const NAMES = Object.keys(EMPTY) as (keyof Form)[];

const fromNames = (value: (name: keyof Form) => unknown): Form =>
  Object.fromEntries(NAMES.map((name) => [name, value(name)])) as Form;

/** As it is before they type. */
export const formOf = (member: CareTeamMember | null): Form =>
  // eslint-disable-next-line security/detect-object-injection -- one of the names above
  member ? fromNames((name) => member[name] ?? "") : EMPTY;

/** One field as it is sent. The API writes the address of a website in full. */
function said(form: Form, name: keyof Form): string | boolean | null {
  // eslint-disable-next-line security/detect-object-injection -- one of the names above
  const value = form[name];
  if (typeof value === "boolean") return value;
  const text = value.trim();
  return (name === "portalUrl" && webAddress(text)) || text || null;
}

export const changedNames = (form: Form, base: Form): (keyof Form)[] =>
  NAMES.filter((name) => said(form, name) !== said(base, name));

/** What they changed since `base`, put into what is saved now. */
export function carryOver(form: Form, base: Form, now: Form): Form {
  const changed = changedNames(form, base);
  // eslint-disable-next-line security/detect-object-injection -- one of the names above
  return fromNames((name) => (changed.includes(name) ? form[name] : now[name]));
}

/** What was changed in the form, and also somewhere else to something else. */
export function clashesOf(form: Form, base: Form, now: Form): (keyof Form)[] {
  const [here, there] = [changedNames(form, base), changedNames(now, base)];
  return changedNames(form, now).filter((name) => here.includes(name) && there.includes(name));
}

/** The first thing that the API would refuse. */
export function problemOf(form: Form): FieldProblem | null {
  const found = findProblem(
    FIELDS.map(({ name, label, needed }) => ({
      // eslint-disable-next-line security/detect-object-injection -- one of the names above
      ...{ id: name, label: t("en", label), value: form[name], limit: CARE_TEAM_LIMITS[name] },
      ...(needed && { needed: t("en", needed) }),
    })),
  );
  if (found) return found;
  const portal = form.portalUrl.trim();
  if (!portal) return null;
  const address = webAddress(portal);
  if (address && address.length <= CARE_TEAM_LIMITS.portalUrl) return null;
  return { id: "portalUrl", message: t("en", "careTeam.portalUrl.wrong") };
}

const pick = (form: Form, names: (keyof Form)[]): Partial<CareTeamFields> =>
  Object.fromEntries(names.map((name) => [name, said(form, name)]));

export const allFields = (form: Form) => pick(form, NAMES);
export const changedFields = (form: Form, base: Form) => pick(form, changedNames(form, base));
