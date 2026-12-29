import { useEffect, useState } from "react";

import { useAccount } from "../lib/account";
import { bootstrapSession, onAuthChange } from "../lib/api";
import { KeepsCardCopy } from "../lib/me/follow-card";
import { SignedInAs } from "../lib/signed-in";
import { keepNoCopies } from "../records/picked";
import { AccountNotReadyScreen, AccountUnknownScreen } from "../screens/AccountScreen";
import { LoadingOrCard } from "../screens/me/KeptCard";
import { Loading } from "../ui/states";

import { AuthStack } from "./AuthStack";
import { MainNavigator } from "./MainNavigator";

/**
 * The five places, for an account that is ready. Anything else takes their place, so that nothing
 * of them stays on the screen or in memory.
 */
function SignedIn() {
  const { view, check } = useAccount();
  if (view.is === "loading") return <LoadingOrCard />;
  if (view.is === "failed") return <AccountUnknownScreen why={view.why} check={check} />;
  const { me } = view;
  if (me.accountState !== "ready") {
    return <AccountNotReadyScreen state={me.accountState} check={check} />;
  }
  return (
    <SignedInAs me={me}>
      <KeepsCardCopy />
      <MainNavigator />
    </SignedInAs>
  );
}

export function RootNavigator() {
  const [hydrated, setHydrated] = useState(false);
  const [signedIn, setSignedIn] = useState(false);

  // Before anyone can choose a file: also if Android closed the app during an upload.
  useEffect(keepNoCopies, []);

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
