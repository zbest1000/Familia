"use client";

import { t } from "@familia/copy";
import { accountProblem } from "@familia/sdk";
import { useRouter } from "next/navigation";
import { Suspense, useEffect } from "react";

import { afterAccount } from "@/lib/after-sign-up";
import { AgreeForm } from "@/lib/agree-form";
import { api } from "@/lib/api";
import { toSend } from "@/lib/details-form";
import { signedInAs, workedAnyway } from "@/lib/emailed-code";
import { KINDS } from "@/lib/legal-texts";
import { withNext } from "@/lib/safe-next";
import { goOnSignedIn } from "@/lib/session";

import { AfterCode, type Ended, useNext, useSignUp } from "../sign-up";

import type { Agreements } from "@familia/sdk";

export default function SignUpPrivacyPage() {
  return (
    <Suspense fallback={null}>
      <YourPrivacy />
    </Suspense>
  );
}

function YourPrivacy() {
  const router = useRouter();
  const next = useNext();
  const { familyEnabled, typed, ended, end, setAskedAgain, busy, setBusy } = useSignUp();

  // Loaded again, so what was typed is gone. Or changed since, with the browser's Back and
  // Forward around it.
  const [isGone, isOpen] = [!typed && !ended, !typed?.done && !ended];
  useEffect(() => {
    if (!isOpen) return;
    if (isGone) setAskedAgain(true);
    router.replace(withNext("/signup/details", next));
  }, [isGone, isOpen, next, router, setAskedAgain]);

  /** True if this page is done. Throws if nobody can tell, or if they can try again. */
  async function makeAccount(accept: Agreements): Promise<boolean> {
    if (!typed?.done) return false;
    const { email, done } = typed;
    setBusy(true);
    try {
      // With the address, because all tabs share one sign-up, and these details must not go
      // to another one.
      await api.completeSignup({
        ...toSend(done),
        email,
        lastName: done.lastName.trim() || undefined,
        accept,
      });
    } catch (err) {
      const why = await whyNot(err, email);
      if (why) {
        setBusy(false);
        if (why === "unknown") throw err;
        end(why);
        return true;
      }
    }
    // Still busy, until the next page is there.
    goOnSignedIn(afterAccount(next, familyEnabled));
    return true;
  }

  if (isOpen) return null;
  return (
    <AfterCode title={t("en", "agree.title")} step={3}>
      {() => (
        <AgreeForm
          kinds={KINDS}
          whatHappens="agree.makesAccount"
          disabled={busy}
          onAgreed={makeAccount}
          onBack={() => router.back()}
        />
      )}
    </AfterCode>
  );
}

/** Why there is no account. Null if there is one, and they are signed in. */
async function whyNot(err: unknown, email: string): Promise<Ended | "unknown" | null> {
  switch (await accountProblem(err)) {
    case "signup_replaced":
      return { why: "replaced", email };
    case "adults_only":
      return { why: "adults_only" };
    case "too_young":
      return { why: "too_young" };
    case "country_closed":
      return { why: "country_closed" };
    case "account_exists":
      return { why: "exists" };
    case "no_signup":
      // It may have worked the last time, without an answer.
      return (await signedInAs(email)) ? null : { why: "over" };
    case null:
      return (await workedAnyway(err, email)) ? null : "unknown";
    default:
      return "unknown";
  }
}
