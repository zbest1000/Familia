import { useEffect, useState } from "react";

import { useAccount } from "../lib/account";
import { bootstrapSession, onAuthChange } from "../lib/api";
import { KeepReminders, useForgetReminders, useZoneOfPhone } from "../lib/reminders/KeepReminders";
import { SignedInAs } from "../lib/signed-in";
import { AccountNotReadyScreen, AccountUnknownScreen } from "../screens/AccountScreen";
import { Loading } from "../ui/states";

import { AuthStack } from "./AuthStack";
import { MainNavigator } from "./MainNavigator";

/**
 * The five places, for an account that is ready. Anything else takes their place, so that nothing
 * of them stays on the screen or in memory.
 */
function SignedIn() {
  const { view, check } = useAccount();
  useForgetReminders(view.is === "known" && view.me.accountState !== "ready");
  if (view.is === "loading") return <Loading />;
  if (view.is === "failed") return <AccountUnknownScreen why={view.why} check={check} />;
  const { me } = view;
  if (me.accountState !== "ready") {
    return <AccountNotReadyScreen state={me.accountState} check={check} />;
  }
  return (
    <SignedInAs me={me}>
      <MainNavigator />
      {/* After the screens, so that a notification can open one of them. */}
      <KeepReminders />
    </SignedInAs>
  );
}

export function RootNavigator() {
  const [hydrated, setHydrated] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  // When they sign out or the session ends, and at a start without anyone, if that failed.
  useForgetReminders(hydrated && !signedIn);
  useZoneOfPhone(signedIn);

  useEffect(() => {
    void (async () => {
      const { accessToken } = await bootstrapSession();
      setSignedIn(Boolean(accessToken));
      setHydrated(true);
    })();
    const unsub = onAuthChange((token) => setSignedIn(Boolean(token)));
    return () => unsub();
  }, []);

  if (!hydrated) return <Loading />;
  return signedIn ? <SignedIn /> : <AuthStack />;
}
