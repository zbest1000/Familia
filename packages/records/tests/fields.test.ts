// The labels of the choices are put together from strings, which TypeScript doesn't check.

import { en } from "@familia/copy";
import { RECORD_KINDS } from "@familia/domain";
import { expect, it } from "vitest";

import { type FieldSpec, RECORD_FIELDS } from "../src/index";

const textsOf = (field: FieldSpec): unknown[] => [
  ...[field.label, field.hint],
  ...("needed" in field ? [field.needed] : []),
  ...("unanswered" in field ? [field.unanswered] : []),
  ...("choices" in field ? field.choices.map(({ label }) => label) : []),
];

it.each(RECORD_KINDS)("every text in the form for %s is there", (kind) => {
  // eslint-disable-next-line security/detect-object-injection -- one of our own names
  const used = RECORD_FIELDS[kind].flatMap(textsOf).filter((key) => key !== undefined);
  expect(used.length).toBeGreaterThan(5);
  expect(used.filter((key) => !Object.hasOwn(en, String(key)))).toEqual([]);
});
