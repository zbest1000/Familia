import { t } from "@familia/copy";
import { redirect } from "next/navigation";

import { Drafts } from "@/lib/drafts";
import { familyOn } from "@/lib/family";
import { Saving } from "@/lib/saving";
import { RequireSession } from "@/lib/session";

import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: t("en", "family.setup.title") };

/** The last step of "Your account", before the health questions. Only with family features. */
export default function SetUpFamilyLayout({ children }: { children: ReactNode }) {
  if (!familyOn()) redirect("/home");
  return (
    <RequireSession familyEnabled>
      <Drafts>
        <Saving>{children}</Saving>
      </Drafts>
    </RequireSession>
  );
}
