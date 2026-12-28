import { t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";

import { familyOn } from "@/lib/family";

import type { Metadata } from "next";

const titleNow = () => t("en", familyOn() ? "invite.title" : "share.notAvailableTitle");

export const generateMetadata = (): Metadata => ({ title: titleNow() });

/** Where links from before there were families lead: see [token]/route.ts. */
export default function OldInvitePage() {
  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <Heading level={1}>{titleNow()}</Heading>
      <Card className="mt-6">
        <Text emphasis="secondary">
          {t("en", familyOn() ? "invite.ended" : "share.notAvailable")}
        </Text>
        <Link href="/home" className="mt-4 inline-block text-sm underline">
          {t("en", "page.goHome")}
        </Link>
      </Card>
    </main>
  );
}
