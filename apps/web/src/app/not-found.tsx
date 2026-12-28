import { t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";

import type { Metadata } from "next";

export const metadata: Metadata = { title: t("en", "page.notFoundTitle") };

// The one in Next.js has styles in the page, which the policy does not allow.
export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <Heading level={1}>{t("en", "page.notFoundTitle")}</Heading>
      <Card className="mt-6">
        <Text emphasis="secondary">{t("en", "page.notFound")}</Text>
        <Link href="/home" className="mt-4 inline-block text-sm underline">
          {t("en", "page.goHome")}
        </Link>
      </Card>
    </main>
  );
}
