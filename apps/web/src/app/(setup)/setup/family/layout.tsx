import { t } from "@familia/copy";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { afterFamily, toHealthQuestions } from "@/lib/after-sign-up";
import { Drafts } from "@/lib/drafts";
import { familyOn, nextOf } from "@/lib/family";
import { Saving } from "@/lib/saving";
import { RequireSession } from "@/lib/session";

import type { Metadata, Route } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: t("en", "family.setup.title") };

/**
 * The last step of "Your account", before the health questions. Without family features it
 * leads on to them, in case that was changed while someone was signing up.
 */
export default async function SetUpFamilyLayout({ children }: { children: ReactNode }) {
  if (!familyOn()) redirect(toHealthQuestions(afterFamily(nextOf(await headers()))) as Route);
  return (
    <RequireSession familyEnabled>
      <Drafts>
        <Saving>{children}</Saving>
      </Drafts>
    </RequireSession>
  );
}
