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
  return (
    <AfterCode title={t("en", "details.title")} step={2}>
      {(email) => (
        <>
          {askedAgain ? <Text className="mt-4">{t("en", "signup.askedAgain")}</Text> : null}
          <Text emphasis="secondary" className="mt-4">
            {t("en", "details.intro")}
          </Text>
          <DetailsForm
            start={typed?.email === email ? typed.details : NO_DETAILS}
            onDone={(details) => {
              setTyped({ email, details });
              setAskedAgain(false);
              router.push(withNext("/signup/privacy", next));
            }}
          />
        </>
      )}
    </AfterCode>
  );
}
