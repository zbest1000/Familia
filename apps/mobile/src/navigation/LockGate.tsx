import { t } from "@familia/copy";
import { useEffect, useState, type ReactNode } from "react";

import { getUserId, onAuthChange, signOut } from "../lib/api";
import { readLock, useLock } from "../lib/lock/lock";
import { notice } from "../lib/notice";
import { LockFrame } from "../screens/lock/LockFrame";
import { CantReadScreen, LockScreen } from "../screens/lock/LockScreen";
import { Loading } from "../ui";

import { whenUnlocked } from "./when-unlocked";

/**
 * In front of everything that someone sees who is signed in. Its children are only made while the lock
 * is open, or while there is none yet: whoever draws pages with health data inside of it asks for a
 * PIN first then, as `RootNavigator` does.
 */
export function LockGate({ children }: { children: ReactNode }) {
  const view = useLock();
  /** A session that doesn't say whose it is. Nobody can tell whose PIN to ask for. */
  const [isOfNobody, setOfNobody] = useState(false);
  const isWaiting = view.is === "reading" || view.is === "cantRead";
  useEffect(() => {
    if (!isWaiting) return undefined;
    const look = () => {
      const person = getUserId();
      if (person) void readLock(person);
      else setOfNobody(true);
    };
    look();
    const stopAuth = onAuthChange((token) => {
      if (token) look();
    });
    const stopUnlocked = whenUnlocked(look);
    return () => {
      stopAuth();
      stopUnlocked();
    };
  }, [isWaiting]);

  if (isOfNobody || view.is === "lost") return <SignsOut why="lost" />;
  if (view.is === "signingOut") return <SignsOut why="tries" />;
  if (view.is === "reading") return <Loading />;
  if (view.is === "cantRead") return <CantReadScreen />;
  if (view.is === "locked") return <LockScreen view={view} />;
  return <>{children}</>;
}

/** Ends it here, and says why over the sign-in page. Without a connection too. */
function SignsOut({ why }: { why: "tries" | "lost" }) {
  useEffect(() => {
    // Signing out clears the notices, so this one comes after it.
    void signOut().then(() =>
      notice.show(t("en", "phone.lock.out"), t("en", `phone.lock.out.${why}`)),
    );
  }, [why]);
  return <LockFrame title={t("en", "phone.signingOut")} />;
}
