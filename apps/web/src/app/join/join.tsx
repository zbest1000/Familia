"use client";

import { t } from "@familia/copy";
import { Heading } from "@familia/ui-web";

import { MAIN_LINK } from "@/lib/buttons";
import { JoinFamily } from "@/lib/join-family";
import { useJoinToken } from "@/lib/join-link";
import { NewPageLink } from "@/lib/new-page-link";
import { WithOrWithoutSession } from "@/lib/session";

export function Join() {
  // Here, so that the address is clean before anything asks who is signed in.
  const link = useJoinToken();
  return (
    <WithOrWithoutSession>
      {(signedIn) => (
        <main className="mx-auto max-w-md px-4 py-16">
          <Heading level={1}>{t("en", "join.title")}</Heading>
          <JoinFamily
            link={link}
            signedIn={signedIn}
            onNotNow={() => window.location.assign(signedIn ? "/family" : "/")}
            goOn={
              <NewPageLink href="/family" className={MAIN_LINK}>
                {t("en", "family.one.back")}
              </NewPageLink>
            }
          />
          {signedIn ? (
            <NewPageLink
              href="/family"
              className="mt-8 inline-flex min-h-11 items-center underline"
            >
              {t("en", "action.back")}
            </NewPageLink>
          ) : null}
        </main>
      )}
    </WithOrWithoutSession>
  );
}
