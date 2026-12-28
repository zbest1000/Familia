import { t } from "@familia/copy";
import { Heading, Text } from "@familia/ui-web";

import { familyOn } from "@/lib/family";
import { NewPageLink } from "@/lib/new-page-link";

import { Join } from "./join";

/** What a link to join a family opens. */
export default function JoinPage() {
  if (familyOn()) return <Join />;
  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <Heading level={1}>{t("en", "join.title")}</Heading>
      <Text className="mt-4">{t("en", "join.notAvailable")}</Text>
      {/* A new page, because the address of this one can hold a secret. */}
      <NewPageLink href="/home" className="mt-4 inline-flex min-h-11 items-center underline">
        {t("en", "page.goHome")}
      </NewPageLink>
    </main>
  );
}
