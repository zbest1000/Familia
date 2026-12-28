import { APP_NAME, t } from "@familia/copy";
import { Heading } from "@familia/ui-web";
import Link from "next/link";

import { MAIN_LINK, SECOND_LINK } from "@/lib/buttons";
import { familyOn } from "@/lib/family";
import { Folders } from "@/lib/folders";
import { label, RECORD_KINDS } from "@/lib/records/kinds";

export default function LandingPage() {
  return (
    <main className="mx-auto grid max-w-5xl items-center gap-x-16 gap-y-10 px-4 py-10 md:grid-cols-2 md:py-20">
      <div className="min-w-0">
        <Heading level={1} className="!text-2xl">
          {APP_NAME}
        </Heading>
        <p className="mt-6 font-title text-5xl font-bold leading-none tracking-tight">
          {t("en", "landing.intro")}
        </p>
        <p className="mt-4 text-lg text-ink-600">{t("en", "landing.about")}</p>
        {familyOn() ? (
          <p className="mt-2 text-lg text-ink-600">{t("en", "landing.family")}</p>
        ) : null}
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/signup" className={MAIN_LINK}>
            {t("en", "landing.signUp")}
          </Link>
          <Link href="/signin" className={SECOND_LINK}>
            {t("en", "landing.signIn")}
          </Link>
        </div>
      </div>

      <Folders
        items={[
          ...RECORD_KINDS.map((kind) => ({ kind, name: label(kind, "title") })),
          { kind: "documents", name: "nav.documents" },
        ]}
      />

      <section aria-labelledby="promise" className="md:col-span-2">
        <Heading level={2} id="promise">
          {t("en", "promise.title")}
        </Heading>
        <ul className="mt-2 list-disc space-y-1 pl-6">
          <li>{t("en", "promise.line1")}</li>
          <li>{t("en", "promise.line2")}</li>
        </ul>
      </section>
    </main>
  );
}
