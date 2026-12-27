"use client";

import { t } from "@familia/copy";
import { Heading, Text } from "@familia/ui-web";
import { useRouter } from "next/navigation";

import { CreateFamily } from "@/lib/create-family";

export default function NewFamilyPage() {
  const router = useRouter();
  return (
    <main className="mx-auto max-w-md px-4 py-8">
      <Heading level={1}>{t("en", "family.new.title")}</Heading>
      <Text emphasis="secondary" className="mt-2">
        {t("en", "family.new.intro")}
      </Text>
      {/* In place of this page, so that Back doesn't offer to make it once more. */}
      <CreateFamily
        unsure="family.new.unsure"
        onCreated={(id) => router.replace(`/family/${id}`)}
      />
    </main>
  );
}
