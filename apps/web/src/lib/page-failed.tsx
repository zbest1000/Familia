import { t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";

import { NewPageLink } from "@/lib/new-page-link";

/** Shown in place of a page that broke. The one in Next.js has styles in the page. */
export function PageFailed() {
  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <Heading level={1}>{t("en", "page.failedTitle")}</Heading>
      <Card className="mt-6">
        <Text emphasis="secondary">{t("en", "page.failed")}</Text>
        {/* Not the reset() of Next.js: that shows the same answer of the server again. */}
        <button
          onClick={() => window.location.reload()}
          className="mr-4 mt-4 rounded-md bg-zinc-900 px-3 py-2 text-sm font-semibold text-white"
        >
          {t("en", "page.tryAgain")}
        </button>
        <NewPageLink href="/home" className="mt-4 inline-block text-sm underline">
          {t("en", "page.goHome")}
        </NewPageLink>
      </Card>
    </main>
  );
}
