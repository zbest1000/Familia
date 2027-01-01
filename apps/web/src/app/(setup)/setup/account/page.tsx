"use client";

import { t } from "@familia/copy";
import { accountProblem, type Agreements } from "@familia/sdk";
import { Text } from "@familia/ui-web";
import { useSearchParams } from "next/navigation";
import { type ReactNode, Suspense, useCallback, useEffect, useState } from "react";

import { AgreeForm } from "@/lib/agree-form";
import { agreedBefore } from "@/lib/agreements";
import { api } from "@/lib/api";
import { type AllDetails, type Details, DetailsForm, toSend } from "@/lib/details-form";
import { FocusedTitle } from "@/lib/focused-title";
import { isNewer, KINDS, missingFor, newestTexts, type Texts, TEXTS } from "@/lib/legal-texts";
import { LoadFailed } from "@/lib/load-failed";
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
  return useCallback(() => window.location.replace(next), [next]);
};

function FromBefore() {
  const { user } = useSession();
  const goOn = useGoOn();
  const params = useSearchParams();
  const stored = user.dateOfBirth?.slice(0, 10) ?? null;
  const [details, setDetails] = useState<Details>({
    firstName: user.firstName,
    lastName: user.lastName ?? "",
    dateOfBirth: stored ?? "",
    country: user.country ?? "",
  });
  /** What Continue accepted. Any edit takes it back, so nobody agrees with older details. */
  const [done, setDone] = useState<AllDetails | null>(null);

  // Only the step is in the address, so that Back leads to the details. What was typed is
  // in memory, and asked again after the page was loaded again.
  const isAtPrivacy = params.get("step") === "privacy";
  if (!done || !isAtPrivacy) {
    return (
      <Step key="details" title={t("en", "details.title")} step={1}>
        <Text emphasis="secondary" className="mt-4">
          {t("en", "details.intro")}
        </Text>
        <DetailsForm
          details={details}
          askAbout={stored}
          onEdit={(some) => {
            setDetails((before) => ({ ...before, ...some }));
            setDone(null);
          }}
          onDone={(accepted) => {
            setDone(accepted);
            // Forward led here already, with details that were changed since.
            if (isAtPrivacy) return;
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
        problem === "adults_only" ||
        problem === "too_young" ||
        problem === "country_closed" ||
        problem === "already_set_up";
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
  const [texts, setTexts] = useState<Texts>(TEXTS);
  const missing = missingFor(user.consents, texts);

  async function accept(versions: Agreements): Promise<boolean> {
    // eslint-disable-next-line security/detect-object-injection -- one of two names
    for (const kind of missing) await api.acceptText(kind, versions[kind]);
    goOn();
    return true;
  }

  return (
    <Step title={t("en", "agree.title")}>
      {missing.length > 0 ? (
        <AgreeForm
          kinds={missing}
          texts={texts}
          changed={agreedBefore(user.consents)}
          onAgreed={accept}
        />
      ) : (
        <NotHereYet onFound={setTexts} />
      )}
    </Step>
  );
}

/**
 * The API asks for an agreement to a text that this page doesn't know: this page is older
 * than the text, or the whole website is, as while a new version of everything is installed.
 */
function NotHereYet({ onFound }: { onFound: (texts: Texts) => void }) {
  const { user } = useSession();
  const goOn = useGoOn();
  const [failed, setFailed] = useState(false);

  const look = useCallback(async () => {
    setFailed(false);
    const [newest, me] = await Promise.all([newestTexts(), api.me().catch(() => null)]);
    // Agreed in another tab, for example.
    if (me && me.accountState !== "needs_consent") return goOn();
    const texts = newest && {
      // An older server can answer too.
      terms: isNewer("terms", newest, TEXTS) ? newest.terms : TEXTS.terms,
      health_data: isNewer("health_data", newest, TEXTS) ? newest.health_data : TEXTS.health_data,
    };
    if (texts && missingFor(user.consents, texts).length > 0) onFound(texts);
    else setFailed(true);
  }, [goOn, onFound, user]);
  useEffect(() => void look(), [look]);

  return failed ? (
    <LoadFailed
      className="mt-6"
      message={t("en", "agree.notHereYet")}
      onRetry={() => void look()}
    />
  ) : (
    <Text emphasis="secondary" className="mt-4">
      {t("en", "state.loading")}
    </Text>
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
