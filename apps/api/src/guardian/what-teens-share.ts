import type { ReadTx } from "../common/user-db.service";

/**
 * The hook for sharing. A guardian always sees GUARDIAN_ALWAYS_SEES of @familia/domain: the
 * teen's name, age and emergency card. Anything more is the teen's own choice, made with the
 * same choices as for sharing in a family. Those did not exist when this was written, so it
 * is nothing.
 *
 * To add them: return here what the teen chose to share with this guardian, read by a function
 * in the database that checks the choice. The guardian's page then lists it. Never give a
 * guardian more because they are the guardian.
 */
export function whatTeenSharesWithGuardian(
  _tx: ReadTx,
  _link: { linkId: string; guardianUserId: string },
): Promise<string[]> {
  return Promise.resolve([]);
}
