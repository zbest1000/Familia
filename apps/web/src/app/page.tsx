import { APP_NAME, t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";

export default function LandingPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-12">
      <Heading level={1}>{APP_NAME}</Heading>
      <Text emphasis="secondary" className="mt-2">
        {t("en", "landing.intro")}
      </Text>

      <div className="mt-6 flex flex-wrap gap-3 text-sm font-semibold">
        <Link
          href="/signup"
          className="rounded-md bg-zinc-900 px-4 py-2 text-white dark:bg-zinc-100 dark:text-zinc-900"
        >
          {t("en", "landing.signUp")}
        </Link>
        <Link
          href="/signin"
          className="rounded-md border border-zinc-300 px-4 py-2 dark:border-zinc-700"
        >
          {t("en", "landing.signIn")}
        </Link>
      </div>

      <Card className="mt-8">
        <Heading level={2} className="!text-xl">
          {t("en", "promise.title")}
        </Heading>
        <ul className="mt-2 list-disc space-y-1 pl-6 text-sm">
          <li>{t("en", "promise.line1")}</li>
          <li>{t("en", "promise.line2")}</li>
        </ul>
      </Card>
    </main>
  );
}
