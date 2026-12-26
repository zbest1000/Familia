import { readFileSync } from "node:fs";

import { Ajv } from "ajv";
import { expect } from "vitest";

const schema = JSON.parse(
  readFileSync(new URL("./schema/fhir.schema.json", import.meta.url), "utf8"),
) as Record<string, unknown>;

// ajv knows this keyword only by its later name, and the file is kept as HL7
// published it.
delete schema.id;
delete schema.$schema;

const ajv = new Ajv({ strict: false, allErrors: true });
ajv.addSchema(schema, "fhir");

/** Checks what a receiver would read: the resource after a trip through JSON. */
export function schemaErrors(resource: { resourceType: string }): string[] {
  const validate = ajv.getSchema(`fhir#/definitions/${resource.resourceType}`);
  if (!validate) throw new Error(`no schema for ${resource.resourceType}`);
  const received: unknown = JSON.parse(JSON.stringify(resource));
  if (validate(received)) return [];
  return (validate.errors ?? []).map((e) => `${e.instancePath} ${e.message ?? ""}`);
}

export function expectValidR4(resource: { resourceType: string }): void {
  expect(schemaErrors(resource)).toEqual([]);
}
