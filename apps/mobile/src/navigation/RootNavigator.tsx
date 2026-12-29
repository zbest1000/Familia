import { useEffect, useState } from "react";

import { useAccount } from "../lib/account";
import { bootstrapSession, onAuthChange } from "../lib/api";
import { draftsInMemory, forgetInMemory } from "../lib/in-memory";
import { KeepsCardCopy } from "../lib/me/follow-card";
import { notice } from "../lib/notice";
import { KeepReminders, useForgetReminders, useZoneOfPhone } from "../lib/reminders/KeepReminders";
import { SignedInAs } from "../lib/signed-in";
import { keepNoCopies } from "../records/picked";
import {
  AccountLoadingScreen,
  AccountNotReadyScreen,
  AccountUnknownScreen,
} from "../screens/AccountScreen";
import { KeptCardOver } from "../screens/me/KeptCard";
import { Loading, Notices } from "../ui";

import { AuthStack } from "./AuthStack";
import { MainNavigator } from "./MainNavigator";
import { Pages } from "./Pages";

/**
 * The five places, for an account that is ready. Anything else takes their place, so that nothing
 * of them stays on the screen or in memory.
 */
function SignedIn() {
  const account = useAccount();
  const { view } = account;
  const cantBeUsed = view.is === "known" && view.me.accountState !== "ready";
  useForgetReminders(cantBeUsed);
  useEffect(() => {
    if (cantBeUsed) forgetInMemory();
  }, [cantBeUsed]);
  return (
    <KeptCardOver>
      <ForAccount {...account} />
    </KeptCardOver>
  );
}

function ForAccount({ view, check }: ReturnType<typeof useAccount>) {
  if (view.is === "loading") return <AccountLoadingScreen check={check} />;
  if (view.is === "failed") return <AccountUnknownScreen why={view.why} check={check} />;
  const { me } = view;
  if (me.accountState !== "ready") {
    return <AccountNotReadyScreen state={me.accountState} check={check} />;
  }
  return (
    <Pages whose={me.id}>
      <SignedInAs me={me} drafts={draftsInMemory(me.id)}>
        <KeepsCardCopy />
        <MainNavigator />
        {/* After the screens, so that a notification can open one of them. */}
        <KeepReminders />
      </SignedInAs>
    </Pages>
  );
}

export function RootNavigator() {
  const [hydrated, setHydrated] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  // At a start without anyone. Signing out removes them too: see lib/at-sign-out.ts.
  useForgetReminders(hydrated && !signedIn);
  useZoneOfPhone(signedIn);

  // Before anyone can choose a file: also if Android closed the app during an upload.
  useEffect(keepNoCopies, []);

  useEffect(() => {
    void (async () => {
      const { accessToken } = await bootstrapSession();
      if (!accessToken) forgetInMemory();
      setSignedIn(Boolean(accessToken));
      setHydrated(true);
    })();
    const unsub = onAuthChange((token) => {
      notice.clear();
      if (!token) forgetInMemory();
      setSignedIn(Boolean(token));
    });
    return () => unsub();
  }, []);

  if (!hydrated) return <Loading />;
  return (
    <Notices>
      {signedIn ? (
        <SignedIn />
      ) : (
        <Pages whose={null}>
          <AuthStack />
        </Pages>
      )}
    </Notices>
  );
}
