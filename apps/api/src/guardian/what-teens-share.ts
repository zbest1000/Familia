import { countingVersions } from "@familia/copy";
import { familyEnabled, type SharedKind } from "@familia/domain";

import type { ReadTx } from "../common/user-db.service";

const { terms, health_data } = countingVersions();

/**
 * What a guardian sees beyond GUARDIAN_ALWAYS_SEES of @familia/domain: the kinds of records that
 * the teen chose to share with them, with the same choices as for sharing in a family. The two
 * need a family in common for that, like everyone. Only the names of the kinds: the guardian reads
 * the records with `POST /sharing/read`, which writes that into the teen's log.
 *
 * Never give a guardian more because they are the guardian.
 */
export async function whatTeenSharesWithGuardian(
  tx: ReadTx,
  { linkId }: { linkId: string },
): Promise<SharedKind[]> {
  // Nothing is shared while family features are off, as `/sharing` isn't there then.
  if (!familyEnabled(process.env.FAMILY_ENABLED)) return [];
  const [row] = await tx.$queryRaw<{ kinds: SharedKind[] }[]>`
    SELECT app.my_teen_shares(${linkId}, ${terms}::text[], ${health_data}::text[]) AS kinds`;
  return row?.kinds ?? [];
}
