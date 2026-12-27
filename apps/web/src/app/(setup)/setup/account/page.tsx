"use client";

import { currentConsents, t } from "@familia/copy";
import { accountProblem, type Agreements } from "@familia/sdk";
import { Text } from "@familia/ui-web";
import { useSearchParams } from "next/navigation";
import { type ReactNode, Suspense, useState } from "react";

import { AgreeForm } from "@/lib/agree-form";
import { agreedBefore } from "@/lib/agreements";
import { api } from "@/lib/api";
import { type AllDetails, type Details, DetailsForm, toSend } from "@/lib/details-form";
import { FocusedTitle } from "@/lib/focused-title";
import { KINDS } from "@/lib/legal-texts";
import { Progress } from "@/lib/progress";
import { safeNext } from "@/lib/safe-next";
import { useSession } from "@/lib/session";
import { SignOutButton } from "@/lib/sign-out-button";

/**
 * For someone who is signed in and whose account misses something: their details and both
 * agreements if it is from before we asked for them, or else only the agreements that no
 * longer count.
 */
export default function SetUpAccountPage() {
  return (
    <Suspense fallback={null}>
      <SetUpAccount />
    </Suspense>
  );
}

function SetUpAccount() {
  const { user } = useSession();
  return user.accountState === "needs_details" ? <FromBefore /> : <NewTexts />;
}

/** A new page, which looks at the account again: it is ready now, or closed. */
const useGoOn = () => {
  const next = safeNext(useSearchParams().get("next"));
  return () => window.location.replace(next);
};

function FromBefore() {
  const { user } = useSession();
  const goOn = useGoOn();
  const params = useSearchParams();
  const stored = user.dateOfBirth?.slice(0, 10) ?? null;
  const [start, setStart] = useState<Details>({
    firstName: user.firstName,
    lastName: user.lastName ?? "",
    dateOfBirth: stored ?? "",
    country: user.country ?? "",
  });
  const [done, setDone] = useState<AllDetails | null>(null);

  // Only the step is in the address, so that Back leads to the details. What was typed is
  // in memory, and asked again after the page was loaded again.
  if (!done || params.get("step") !== "privacy") {
    return (
      <Step key="details" title={t("en", "details.title")} step={1}>
        <Text emphasis="secondary" className="mt-4">
          {t("en", "details.intro")}
        </Text>
        <DetailsForm
          start={start}
          askAbout={stored}
          onDone={(details) => {
            setStart(details);
            setDone(details);
            const query = new URLSearchParams(params);
            query.set("step", "privacy");
            window.history.pushState(null, "", `?${query}`);
          }}
        />
      </Step>
    );
  }

  async function setUp(accept: Agreements): Promise<boolean> {
    if (!done) return false;
    try {
      await api.setUpAccount({ ...toSend(done), lastName: done.lastName.trim() || null, accept });
    } catch (err) {
      const problem = await accountProblem(err);
      const isOver =
        problem === "adults_only" || problem === "country_closed" || problem === "already_set_up";
      if (!isOver) throw err;
    }
    goOn();
    return true;
  }

  return (
    <Step key="privacy" title={t("en", "agree.title")} step={2}>
      <AgreeForm
        kinds={KINDS}
        whatHappens="agree.savesDetails"
        onAgreed={setUp}
        onBack={() => window.history.back()}
      />
    </Step>
  );
}

/** Their details are known, and only a text is newer. */
function NewTexts() {
  const { user } = useSession();
  const goOn = useGoOn();
  const states = currentConsents(user.consents.filter(({ withdrawnAt }) => !withdrawnAt));
  // eslint-disable-next-line security/detect-object-injection -- one of two names
  const missing = KINDS.filter((kind) => states[kind] === "missing");

  async function accept(versions: Agreements): Promise<boolean> {
    // eslint-disable-next-line security/detect-object-injection -- one of two names
    for (const kind of missing) await api.acceptText(kind, versions[kind]);
    goOn();
    return true;
  }

  return (
    <Step title={t("en", "agree.title")}>
      <AgreeForm kinds={missing} changed={agreedBefore(user.consents)} onAgreed={accept} />
    </Step>
  );
}

function Step({ title, step, children }: { title: string; step?: number; children: ReactNode }) {
  const { signOut } = useSession();
  return (
    <main className="mx-auto max-w-md px-4 py-16">
      {step ? <Progress stage="progress.account" step={step} of={2} /> : null}
      <FocusedTitle>{title}</FocusedTitle>
      {children}
      <div className="mt-8">
        <SignOutButton signOut={signOut} />
      </div>
    </main>
  );
}
