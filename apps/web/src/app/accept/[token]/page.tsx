import { t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";

import { familyOn } from "@/lib/family";
import { NewPageLink } from "@/lib/new-page-link";

import { AcceptInvite } from "./accept-invite";

import type { Metadata } from "next";

export const generateMetadata = (): Metadata => ({
  title: t("en", familyOn() ? "invite.title" : "share.notAvailableTitle"),
});

export default function AcceptInvitePage() {
  if (familyOn()) return <AcceptInvite />;
  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <Heading level={1}>{t("en", "share.notAvailableTitle")}</Heading>
      <Card className="mt-6">
        <Text emphasis="secondary">{t("en", "share.notAvailable")}</Text>
        <NewPageLink href="/home" className="mt-4 inline-block text-sm underline">
          {t("en", "page.goHome")}
        </NewPageLink>
      </Card>
    </main>
  );
}
