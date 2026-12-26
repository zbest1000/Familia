import { RequireSession } from "@/lib/session";

import type { ReactNode } from "react";

export default function SignedInLayout({ children }: { children: ReactNode }) {
  return <RequireSession>{children}</RequireSession>;
}
