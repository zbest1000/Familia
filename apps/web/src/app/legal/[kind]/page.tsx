import { t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import { notFound } from "next/navigation";

import { isKind, TEXTS } from "@/lib/legal-texts";
import { SupportLink } from "@/lib/support";

import type { Metadata } from "next";

type Props = { params: Promise<{ kind: string }> };

async function textOf({ params }: Props) {
  const { kind } = await params;
  if (!isKind(kind)) notFound();
  // eslint-disable-next-line security/detect-object-injection -- one of two names
  return TEXTS[kind];
}

export const generateMetadata = async (props: Props): Promise<Metadata> => ({
  title: (await textOf(props)).title,
});

export default async function LegalPage(props: Props) {
  const { title, body, version, draft } = await textOf(props);
  return (
    <main className="mx-auto max-w-2xl px-4 py-12">
      <Heading level={1}>{title}</Heading>
      <Text emphasis="secondary" className="mt-2 text-sm">
        {t("en", "legal.version", { version })}
      </Text>
      {draft ? (
        <Text emphasis="secondary" className="text-sm">
          {t("en", "legal.draft")}
        </Text>
      ) : null}
      <Card className="mt-6 space-y-4">
        {body.map((paragraph) => (
          <Text key={paragraph}>{paragraph}</Text>
        ))}
      </Card>
      <Heading level={2} className="mb-2 mt-8">
        {t("en", "support.title")}
      </Heading>
      <SupportLink />
    </main>
  );
}
