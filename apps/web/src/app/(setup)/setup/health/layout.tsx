import { Drafts } from "@/lib/drafts";
import { familyOn } from "@/lib/family";
import { HealthAnswers } from "@/lib/health/use-health";
import { NewsOfForms, Saving } from "@/lib/saving";
import { RequireSession } from "@/lib/session";

import type { ReactNode } from "react";

/** Around the seven screens, so that what was typed is there on the way back. */
export default function SetUpHealthLayout({ children }: { children: ReactNode }) {
  return (
    <RequireSession familyEnabled={familyOn()}>
      <Drafts>
        <Saving>
          <NewsOfForms />
          <HealthAnswers>{children}</HealthAnswers>
        </Saving>
      </Drafts>
    </RequireSession>
  );
}
