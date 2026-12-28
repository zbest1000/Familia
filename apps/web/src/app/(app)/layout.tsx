import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { Drafts } from "@/lib/drafts";
import { KeepsEmergencyCopy } from "@/lib/emergency/keeps-copy";
import { familyOn, isFamilyPage } from "@/lib/family";
import { AppFrame } from "@/lib/navigation";
import { Saving } from "@/lib/saving";
import { RequireSession } from "@/lib/session";

import type { ReactNode } from "react";

/**
 * The health questions after signing up are in here too, so that what was typed there is kept
 * when someone goes Back to Home, for example. It lasts as long as their turn at this tab.
 */
export default async function SignedInLayout({ children }: { children: ReactNode }) {
  // The server renders nothing inside RequireSession, so with (gated)/layout.tsx alone it
  // would answer 200, and the browser would find the redirect later.
  if (!familyOn() && isFamilyPage(await headers())) redirect("/home");
  return (
    <RequireSession familyEnabled={familyOn()}>
      <KeepsEmergencyCopy />
      <Drafts>
        <Saving>
          <AppFrame>{children}</AppFrame>
        </Saving>
      </Drafts>
    </RequireSession>
  );
}
