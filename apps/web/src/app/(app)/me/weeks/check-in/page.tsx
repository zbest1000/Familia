import { testersOnly } from "@familia/domain";

import { PregnancyCheckInPage } from "@/lib/pregnancy/check-in-page";

export default function WeeksCheckInPage() {
  return <PregnancyCheckInPage testers={testersOnly(process.env.TESTERS_ONLY)} />;
}
