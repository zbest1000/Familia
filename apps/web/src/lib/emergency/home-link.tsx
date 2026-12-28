import { t } from "@familia/copy";
import { Card } from "@familia/ui-web";
import Link from "next/link";

import { GO_ON, Icon } from "@/lib/record-looks";

/** On Home, so that the card is one press away. */
export function EmergencyHomeLink() {
  return (
    <Card className="mt-8 !p-0">
      <Link
        href="/me/emergency"
        className="flex min-h-11 items-center justify-between gap-3 rounded-2xl px-4 py-3 hover:bg-ink-50"
      >
        <span className="min-w-0">
          <span className="block text-lg font-medium">{t("en", "emergency.title")}</span>
          <span className="block text-sm text-ink-600">{t("en", "emergency.about")}</span>
        </span>
        <Icon lines={GO_ON} className="text-ink-400" />
      </Link>
    </Card>
  );
}
