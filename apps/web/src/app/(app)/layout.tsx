import { familyOn } from "@/lib/family";
import { RequireSession } from "@/lib/session";

import type { ReactNode } from "react";

export default function SignedInLayout({ children }: { children: ReactNode }) {
  return <RequireSession familyEnabled={familyOn()}>{children}</RequireSession>;
}
