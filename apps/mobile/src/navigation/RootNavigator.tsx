import { useEffect, useState } from "react";
import { AppState } from "react-native";

import { useAccount } from "../lib/account";
import { bootstrapSession, getUserId, onAuthChange, storeAgain } from "../lib/api";
import {
  useForgetGlance,
  useForgetOld,
  useRestGlance,
  useWatchSays,
} from "../lib/glance/KeepGlance";
import { draftsInMemory, forgetInMemory } from "../lib/in-memory";
import { useLock, useLockWatch } from "../lib/lock/lock";
import { notice } from "../lib/notice";
import { OpensReminder, useForgetReminders, useZoneOfPhone } from "../lib/reminders/KeepReminders";
import { SignedInAs, type ReadyMe } from "../lib/signed-in";
import { keepNoCopies } from "../records/picked";
import {
  AccountLoadingScreen,
  AccountNotReadyScreen,
  AccountUnknownScreen,
} from "../screens/AccountScreen";
import { MakePinScreen } from "../screens/lock/MakePinScreen";
import { KeptCardOver, OpensCopy } from "../screens/me/KeptCard";
import { Loading, Notices } from "../ui";

import { AuthStack } from "./AuthStack";
import { LockGate } from "./LockGate";
import { MainNavigator } from "./MainNavigator";
import { useAddresses } from "./open-from";
import { OpenFrom } from "./OpenFrom";
import { Pages } from "./Pages";
import { WaitNavigator } from "./WaitNavigator";
import { whenUnlocked } from "./when-unlocked";
import { Workers } from "./Workers";

/**
 * The five places, for an account that is ready. Anything else takes their place, so that nothing
 * of them stays on the screen or in memory. The lock stands in front of all of it but for the copy of
 * the emergency card, and the workers go on beside it.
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
    <>
      <KeptCardOver>
        <LockGate>
          <Notices>
            <ForAccount {...account} />
          </Notices>
        </LockGate>
      </KeptCardOver>
      {/* After the screens, as their effects were always run first. */}
      {view.is === "known" && view.me.accountState === "ready" ? (
        <SignedInAs me={view.me} drafts={draftsInMemory(view.me.id)}>
          <Workers />
        </SignedInAs>
      ) : null}
    </>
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
  if (me.accountState === "needs_guardian") {
    return (
      // Nothing of it is kept. Once someone has confirmed them, `Ready` takes its place.
      <Pages whose={null}>
        <SignedInAs me={me}>
          <WaitNavigator />
        </SignedInAs>
        <OpensCopy />
      </Pages>
    );
  }
  if (me.accountState !== "ready") {
    return (
      <>
        <AccountNotReadyScreen state={me.accountState} check={check} />
        <OpensCopy />
      </>
    );
  }
  return <Ready me={me} />;
}

/** Nobody sees a page with health data before they have made a PIN. */
function Ready({ me }: { me: ReadyMe }) {
  const isWithout = useLock().is === "none";
  /** Until the quick way was offered too, which comes after the PIN. */
  const [isMaking, setMaking] = useState(isWithout);
  const person = getUserId();
  if (isWithout || isMaking) {
    // While they sign out there is nobody any more.
    if (!person) return null;
    return (
      <>
        <MakePinScreen person={person} onDone={() => setMaking(false)} />
        <OpensCopy />
      </>
    );
  }
  return (
    <Pages whose={me.id}>
      <SignedInAs me={me} drafts={draftsInMemory(me.id)}>
        <MainNavigator />
        {/* After the screens, so that a notification or a widget can open one of them. */}
        <OpensReminder />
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
  // Also while nobody is signed in: the cover comes there too, and somebody has to take it away.
  useLockWatch();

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
  // Each has its own `Notices`, so that none ever lies over the lock page.
  return signedIn ? (
    <SignedIn />
  ) : (
    <Notices>
      <Pages whose={null}>
        <AuthStack />
      </Pages>
    </Notices>
  );
}
