// Whether an account can be used yet, or still. If not, AuthGuard refuses the request, and
// UserDbService refuses to save.

import { currentConsents, type VERSIONS } from "@familia/copy";
import { ForbiddenException } from "@nestjs/common";

import type { AccountConsent, AccountState } from "@familia/domain";
import type { Prisma } from "@prisma/client";

/** What the state depends on, to read together with a user. */
export const ACCOUNT_STATE_FIELDS = {
  dateOfBirth: true,
  country: true,
  restrictedReason: true,
  consentRecords: { select: { kind: true, version: true, withdrawnAt: true } },
} satisfies Prisma.UserSelect;

type StateFields = Prisma.UserGetPayload<{ select: typeof ACCOUNT_STATE_FIELDS }>;

/**
 * The first one that is true. Sharing a name and age with a family does not count here.
 *
 * app.account_state() says the same in the database, for the servers and queries that must
 * not see these fields. Change both: account-state.test.ts compares them.
 */
export function stateOf(user: StateFields, versions?: typeof VERSIONS): AccountState {
  if (user.restrictedReason) return "restricted";
  if (!user.dateOfBirth || !user.country) return "needs_details";

  const accepted = user.consentRecords
    .filter(({ withdrawnAt }) => withdrawnAt === null)
    .map(({ kind, version }) => ({ kind: consentKind(kind), version }));
  const aboutHealth = user.consentRecords.filter(({ kind }) => kind === "health_data");
  // Withdrawing ends every agreement of its kind, so one that is left came after it.
  if (aboutHealth.length > 0 && aboutHealth.every(({ withdrawnAt }) => withdrawnAt !== null)) {
    return "consent_withdrawn";
  }
  const { terms, health_data } = currentConsents(accepted, versions);
  return terms === "current" && health_data === "current" ? "ready" : "needs_consent";
}

/** For a person, in a transaction of their own, or for anyone on the sign-in connection. */
export async function accountState(
  tx: Prisma.TransactionClient,
  userId: string,
): Promise<AccountState> {
  return stateOf(
    await tx.user.findUniqueOrThrow({ where: { id: userId }, select: ACCOUNT_STATE_FIELDS }),
  );
}

export const accountNotReady = (state: AccountState) =>
  new ForbiddenException({ error: "account_not_ready", state });

/** The database allows no other kinds. */
export const consentKind = (kind: string) => kind as AccountConsent["kind"];
