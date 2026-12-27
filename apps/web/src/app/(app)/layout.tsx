import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { Drafts } from "@/lib/drafts";
import { familyOn, isFamilyPage } from "@/lib/family";
import { AppFrame } from "@/lib/navigation";
import { Saving } from "@/lib/saving";
import { RequireSession } from "@/lib/session";

import type { ReactNode } from "react";

export default async function SignedInLayout({ children }: { children: ReactNode }) {
  // The server renders nothing inside RequireSession, so with (gated)/layout.tsx alone it
  // would answer 200, and the browser would find the redirect later.
  if (!familyOn() && isFamilyPage(await headers())) redirect("/home");
  return (
    <RequireSession familyEnabled={familyOn()}>
      <Drafts>
        <Saving>
          <AppFrame>{children}</AppFrame>
        </Saving>
      </Drafts>
    </RequireSession>
  );
}
