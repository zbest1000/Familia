import { redirect } from "next/navigation";

import { familyOn } from "@/lib/family";

import type { ReactNode } from "react";

/**
 * Pages that exist only with family features. Anyone else is sent home. They are inside
 * (app), so that going to one keeps the bar and what someone typed elsewhere. The first
 * page of a visit is judged in (app)/layout.tsx, by the list in lib/family.ts.
 */
export default function FamilyLayout({ children }: { children: ReactNode }) {
  if (!familyOn()) redirect("/home");
  return children;
}
