import { HealthAnswers } from "@/lib/health/use-health";

import type { ReactNode } from "react";

/** Around the seven screens, so that the answers are loaded once. */
export default function SetUpHealthLayout({ children }: { children: ReactNode }) {
  return <HealthAnswers>{children}</HealthAnswers>;
}
