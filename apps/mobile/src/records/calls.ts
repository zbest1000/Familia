import { recordCalls } from "@familia/records";

import { api } from "../lib/api";

import type { RecordKind } from "@familia/domain";

/** Made when it is asked for, so that a list can be shown before the first request. */
export const callsFor = (kind: RecordKind) => {
  const calls = recordCalls(api);
  // eslint-disable-next-line security/detect-object-injection -- one of six names
  return calls[kind];
};
