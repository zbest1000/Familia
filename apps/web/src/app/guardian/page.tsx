"use client";

import { t } from "@familia/copy";
import { Heading, Text } from "@familia/ui-web";

import { MAIN_LINK, SECOND_LINK } from "@/lib/buttons";
import { guardianTokens, useLinkToken } from "@/lib/link-token";
import { NewPageLink } from "@/lib/new-page-link";
import { WithOrWithoutSession } from "@/lib/session";
import { ConfirmTeen } from "@/lib/teen/confirm";

/** What a teen's link for a parent or guardian opens. */
export default function GuardianPage() {
  // Here, so that the address is clean before anything asks who is signed in.
  const link = useLinkToken(guardianTokens);
  return (
    <WithOrWithoutSession>
      {(signedIn) => (
        <main className="mx-auto max-w-md px-4 py-16">
          <Heading level={1}>{t("en", "teen.confirm.title")}</Heading>
          {signedIn ? <ConfirmTeen link={link} /> : <AccountFirst />}
        </main>
      )}
    </WithOrWithoutSession>
  );
}

/** Who asks is for the eyes of someone with an account, so this says nothing about them. */
function AccountFirst() {
  return (
    <>
      <Text className="mt-4">{t("en", "teen.confirm.signedOut")}</Text>
      <Text className="mt-3">{t("en", "teen.confirm.accountFirst")}</Text>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <NewPageLink href="/signup?next=%2Fguardian" className={MAIN_LINK}>
          {t("en", "landing.signUp")}
        </NewPageLink>
        <NewPageLink href="/signin?next=%2Fguardian" className={SECOND_LINK}>
          {t("en", "landing.signIn")}
        </NewPageLink>
      </div>
    </>
  );
}
