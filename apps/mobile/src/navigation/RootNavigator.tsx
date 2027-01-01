import { useEffect, useState } from "react";
import { AppState } from "react-native";

import { on } from "../../modules/glance";
import { useAccount } from "../lib/account";
import { bootstrapSession, onAuthChange, storeAgain } from "../lib/api";
import {
  KeepGlance,
  useForgetGlance,
  useForgetOld,
  useRestGlance,
  useWatchSays,
} from "../lib/glance/KeepGlance";
import { KeepOutbox } from "../lib/glance/KeepOutbox";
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
import { KeptCardOver, OpensCopy } from "../screens/me/KeptCard";
import { Loading, Notices } from "../ui";

import { AuthStack } from "./AuthStack";
import { MainNavigator } from "./MainNavigator";
import { useAddresses } from "./open-from";
import { OpenFrom } from "./OpenFrom";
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
  useRestGlance(cantBeUsed);
  useForgetOld(view.is !== "known");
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
  if (view.is === "loading") {
    return (
      <>
        <AccountLoadingScreen check={check} />
        <OpensCopy waitsFirst />
      </>
    );
  }
  if (view.is === "failed") {
    return (
      <>
        <AccountUnknownScreen why={view.why} check={check} />
        <OpensCopy />
      </>
    );
  }
  const { me } = view;
  if (me.accountState !== "ready") {
    return (
      <>
        <AccountNotReadyScreen state={me.accountState} check={check} />
        <OpensCopy />
      </>
    );
  }
  return (
    <Pages whose={me.id}>
      <SignedInAs me={me} drafts={draftsInMemory(me.id)}>
        <KeepsCardCopy />
        <MainNavigator />
        <KeepGlance />
        <KeepOutbox />
        {/* After the screens, so that a notification or a widget can open one of them. */}
        <KeepReminders />
        <OpenFrom />
      </SignedInAs>
    </Pages>
  );
}

const isInFront = () => AppState.currentState === "active";

/**
 * Who is signed in, or null if that can't be read now. The app can start while the phone is locked,
 * and the phone can lock while it reads. Only if it also fails in front of the person is nobody
 * signed in.
 */
async function whoAtStart(): ReturnType<typeof readAtStart> {
  const wasInFront = isInFront();
  const found = await readAtStart();
  if (found || !isInFront()) return found;
  return wasInFront ? { accessToken: null } : whoAtStart();
}
async function readAtStart(): Promise<{ accessToken: string | null } | null> {
  const found = await bootstrapSession();
  return found === "cantRead" ? null : found;
}

/**
 * When what the phone keeps can surely be read and written: they have the app in front of them, or
 * the phone was unlocked while the app was at the back. Gives what stops it.
 */
function whenUnlocked(hear: () => void): () => void {
  const front = AppState.addEventListener("change", (state) => {
    if (state === "active") hear();
  });
  const stopUnlocked = on("unlocked", hear);
  return () => {
    front.remove();
    stopUnlocked();
  };
}

/** While someone is signed in: what the phone could not keep while it was locked, it keeps now. */
function useStoreAgain(isSignedIn: boolean): void {
  useEffect(() => {
    if (!isSignedIn) return undefined;
    return whenUnlocked(() => void storeAgain());
  }, [isSignedIn]);
}

export function RootNavigator() {
  const [hydrated, setHydrated] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  // At a start without anyone. Signing out removes them too: see lib/at-sign-out.ts.
  useForgetReminders(hydrated && !signedIn);
  useForgetGlance(hydrated && !signedIn);
  useWatchSays();
  useAddresses(signedIn);
  useZoneOfPhone(signedIn);
  useStoreAgain(signedIn);

  // Before anyone can choose a file: also if Android closed the app during an upload.
  useEffect(keepNoCopies, []);

  useEffect(() => {
    let isGone = false;
    let isReading = false;
    const begin = async () => {
      if (isReading) return;
      isReading = true;
      const found = await whoAtStart();
      isReading = false;
      // Without an answer nothing is known, so nothing is removed. It reads again when they open
      // the app or unlock the phone.
      if (isGone || !found) return;
      stop();
      if (!found.accessToken) forgetInMemory();
      setSignedIn(Boolean(found.accessToken));
      setHydrated(true);
    };
    const stop = whenUnlocked(() => void begin());
    void begin();
    const unsub = onAuthChange((token) => {
      notice.clear();
      if (!token) forgetInMemory();
      setSignedIn(Boolean(token));
    });
    return () => {
      isGone = true;
      stop();
      unsub();
    };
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
