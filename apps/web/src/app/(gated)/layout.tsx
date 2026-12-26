import { redirect } from "next/navigation";

import { familyOn } from "@/lib/family";
import { RequireSession } from "@/lib/session";

import type { ReactNode } from "react";

/** Pages that exist only with family features. Anyone else is sent home. */
export default function FamilyLayout({ children }: { children: ReactNode }) {
  if (!familyOn()) redirect("/home");
  return <RequireSession familyEnabled>{children}</RequireSession>;
}
