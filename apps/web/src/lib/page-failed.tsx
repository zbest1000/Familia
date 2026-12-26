import { t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";

/** Shown in place of a page that broke. The one in Next.js has styles in the page. */
export function PageFailed({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <Heading level={1}>{t("en", "page.failedTitle")}</Heading>
      <Card className="mt-6">
        <Text emphasis="secondary">{t("en", "page.failed")}</Text>
        <button
          onClick={reset}
          className="mt-4 rounded-md bg-zinc-900 px-3 py-2 text-sm font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900"
        >
          {t("en", "page.tryAgain")}
        </button>
      </Card>
    </main>
  );
}
