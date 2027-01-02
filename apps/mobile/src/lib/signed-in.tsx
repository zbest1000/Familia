// What every screen behind sign-in can use: who is signed in, and what they typed and did not
// save. It goes away with the screens when they sign out, the session ends or the account can't
// be used any more. So nothing of it outlives their turn at this phone.

import { localeOf } from "@familia/domain";
import { createContext, useContext, type ReactNode } from "react";

import { Drafts } from "./drafts";

import type { DraftBox } from "./in-memory";
import type { Me } from "@familia/sdk";

/** Someone whose account can be used. Only they see the places. */
export type ReadyMe = Extract<Me, { accountState: "ready" }>;

/**
 * Someone from 13 to 17 whom no guardian has confirmed yet, or not any more. They see the page that says
 * so, and what they may still change about their account. Nothing about health.
 */
export type WaitingMe = Exclude<Me, ReadyMe | { accountState: "needs_details" | "restricted" }>;

const SignedInContext = createContext<ReadyMe | WaitingMe | null>(null);

export function SignedInAs({
  me,
  drafts,
  children,
}: {
  me: ReadyMe | WaitingMe;
  /** Where what they type stays, if the phone draws the app anew. */
  drafts?: DraftBox;
  children: ReactNode;
}) {
  return (
    <SignedInContext value={me}>
      {/* A new one for someone else. */}
      <Drafts key={me.id} {...(drafts && { from: drafts })}>
        {children}
      </Drafts>
    </SignedInContext>
  );
}

/**
 * The person who is signed in, also one who waits for a guardian. Only for the few pages that those can
 * open. All others take `useMe`.
 */
export function usePerson(): ReadyMe | WaitingMe {
  const me = useContext(SignedInContext);
  if (!me) throw new Error("useMe needs SignedInAs around it");
  return me;
}

/** The person who is signed in, as the API last said. Their account can be used. */
export function useMe(): ReadyMe {
  const me = usePerson();
  if (me.accountState !== "ready") throw new Error("this page is for an account that is ready");
  return me;
}

/** How their country writes dates and numbers, for `Intl` and `knownInWords`. */
export const useLocale = (): string => localeOf(usePerson().country);
