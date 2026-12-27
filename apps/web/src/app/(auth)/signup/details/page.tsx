"use client";

import { t } from "@familia/copy";
import { Text } from "@familia/ui-web";
import { useRouter } from "next/navigation";
import { Suspense } from "react";

import { DetailsForm, NO_DETAILS } from "@/lib/details-form";
import { withNext } from "@/lib/safe-next";

import { AfterCode, useNext, useSignUp } from "../sign-up";

export default function SignUpDetailsPage() {
  return (
    <Suspense fallback={null}>
      <AboutYou />
    </Suspense>
  );
}

function AboutYou() {
  const router = useRouter();
  const next = useNext();
  const { typed, setTyped, askedAgain, setAskedAgain } = useSignUp();

  /** What is typed on this page, or was before going on to the next one. */
  const detailsFor = (email: string) => (typed?.email === email ? typed.details : NO_DETAILS);

  return (
    <AfterCode title={t("en", "details.title")} step={2}>
      {(email) => (
        <>
          {askedAgain ? <Text className="mt-4">{t("en", "signup.askedAgain")}</Text> : null}
          <Text emphasis="secondary" className="mt-4">
            {t("en", "details.intro")}
          </Text>
          <DetailsForm
            details={detailsFor(email)}
            onEdit={(some) =>
              setTyped((before) => ({
                email,
                details: { ...(before?.email === email ? before.details : NO_DETAILS), ...some },
                done: null,
              }))
            }
            onDone={(details) => {
              setTyped({ email, details, done: details });
              setAskedAgain(false);
              router.push(withNext("/signup/privacy", next));
            }}
          />
        </>
      )}
    </AfterCode>
  );
}
