"use client";

import { t } from "@familia/copy";
import { accountProblem } from "@familia/sdk";
import { useRouter } from "next/navigation";
import { Suspense, useEffect } from "react";

import { AgreeForm } from "@/lib/agree-form";
import { api } from "@/lib/api";
import { toSend } from "@/lib/details-form";
import { signedInAs, workedAnyway } from "@/lib/emailed-code";
import { KINDS } from "@/lib/legal-texts";
import { withNext } from "@/lib/safe-next";
import { goOnSignedIn } from "@/lib/session";

import { AfterCode, useNext, useSignUp } from "../sign-up";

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
  const { typed, ended, end, setAskedAgain } = useSignUp();

  // Loaded again, so what was typed is gone.
  const nothingTyped = !typed && !ended;
  useEffect(() => {
    if (!nothingTyped) return;
    setAskedAgain(true);
    router.replace(withNext("/signup/details", next));
  }, [next, nothingTyped, router, setAskedAgain]);

  /** True if this page is done. Throws if nobody can tell, or if they can try again. */
  async function makeAccount(accept: Agreements): Promise<boolean> {
    if (!typed) return false;
    const { email, details } = typed;
    // All tabs share one sign-up. These details must not go to another address.
    const pending = await api.pendingSignup();
    if (pending && pending.email !== email) {
      end({ why: "replaced", email });
      return true;
    }
    try {
      if (!pending) {
        // It may have worked the last time, without an answer.
        if (await signedInAs(email)) goOnSignedIn(next);
        else end({ why: "over" });
        return true;
      }
      await api.completeSignup({
        ...toSend(details),
        lastName: details.lastName.trim() || undefined,
        accept,
      });
      goOnSignedIn(next);
      return true;
    } catch (err) {
      const problem = await accountProblem(err);
      if (problem === "adults_only" || problem === "country_closed") end({ why: problem });
      else if (problem === "account_exists") end({ why: "exists" });
      else if (problem === "no_signup") end({ why: "over" });
      else if (problem === null && (await workedAnyway(err, email))) goOnSignedIn(next);
      else throw err;
      return true;
    }
  }

  if (nothingTyped) return null;
  return (
    <AfterCode title={t("en", "agree.title")} step={3}>
      {() => (
        <AgreeForm
          kinds={KINDS}
          whatHappens="agree.makesAccount"
          onAgreed={makeAccount}
          onBack={() => router.back()}
        />
      )}
    </AfterCode>
  );
}
