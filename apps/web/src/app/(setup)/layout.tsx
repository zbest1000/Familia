import { familyOn } from "@/lib/family";
import { RequireSession } from "@/lib/session";

import type { ReactNode } from "react";

/** Where an account that is not ready is finished. */
export default function SetupLayout({ children }: { children: ReactNode }) {
  return (
    <RequireSession familyEnabled={familyOn()} setup>
      {children}
    </RequireSession>
  );
}
