import { APP_NAME, t } from "@familia/copy";
import { Heading } from "@familia/ui-web";
import Link from "next/link";

import { LIGHT_LINK, LIGHT_SECOND_LINK } from "@/lib/buttons";
import { familyOn } from "@/lib/family";
import { KindList } from "@/lib/record-looks";
import { label, RECORD_KINDS } from "@/lib/records/kinds";
import { Sky } from "@/lib/sky";

export default function LandingPage() {
  return (
    <main>
      <Sky time="evening">
        <div className="mx-auto max-w-5xl px-4 pb-12 md:pb-16">
          <Heading level={1} className="!text-xl">
            {APP_NAME}
          </Heading>
          <p className="mt-6 max-w-2xl text-5xl font-medium leading-none tracking-tight">
            {t("en", "landing.intro")}
          </p>
          <p className="mt-5 max-w-xl text-lg">{t("en", "landing.about")}</p>
          {familyOn() ? <p className="mt-2 max-w-xl text-lg">{t("en", "landing.family")}</p> : null}
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href="/signup" className={LIGHT_LINK}>
              {t("en", "landing.signUp")}
            </Link>
            <Link href="/signin" className={LIGHT_SECOND_LINK}>
              {t("en", "landing.signIn")}
            </Link>
          </div>
        </div>
      </Sky>

      <div className="mx-auto grid max-w-5xl items-start gap-10 px-4 py-10 md:grid-cols-2">
        <KindList
          items={[
            ...RECORD_KINDS.map((kind) => ({ kind, name: label(kind, "title") })),
            { kind: "documents", name: "nav.documents" },
          ]}
        />
        <section aria-labelledby="promise">
          <Heading level={2} id="promise">
            {t("en", "promise.title")}
          </Heading>
          <ul className="mt-2 list-disc space-y-1 pl-6">
            <li>{t("en", "promise.line1")}</li>
            <li>{t("en", "promise.line2")}</li>
          </ul>
        </section>
      </div>
    </main>
  );
}
