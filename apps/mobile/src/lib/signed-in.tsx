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

const SignedInContext = createContext<ReadyMe | null>(null);

export function SignedInAs({
  me,
  drafts,
  children,
}: {
  me: ReadyMe;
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

/** The person who is signed in, as the API last said. */
export function useMe(): ReadyMe {
  const me = useContext(SignedInContext);
  if (!me) throw new Error("useMe needs SignedInAs around it");
  return me;
}

/** How their country writes dates and numbers, for `Intl` and `knownInWords`. */
export const useLocale = (): string => localeOf(useMe().country);
