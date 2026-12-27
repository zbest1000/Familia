import { t } from "@familia/copy";
import { HEALTH_SCREENS } from "@familia/domain";
import { notFound } from "next/navigation";

import { SetUpScreen } from "@/lib/health/set-up-screen";

import type { Metadata } from "next";

type Props = { params: Promise<{ screen: string }> };

async function numberOf({ params }: Props): Promise<number> {
  const { screen } = await params;
  const number = /^\d$/.test(screen) ? Number(screen) : 0;
  if (number < 1 || number > HEALTH_SCREENS) notFound();
  return number;
}

/** Only which step it is, never what it asks: others can see the tab. */
export async function generateMetadata(props: Props): Promise<Metadata> {
  const step = await numberOf(props);
  const stage = t("en", "progress.health");
  return { title: t("en", "progress.step", { stage, step, of: HEALTH_SCREENS }) };
}

export default async function Page(props: Props) {
  const number = await numberOf(props);
  return <SetUpScreen key={number} number={number} />;
}
