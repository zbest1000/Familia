// For the pages in app/(app)/records/[kind], on the server.

import { t } from "@familia/copy";
import { notFound } from "next/navigation";

import { isId, isRecordKind, label, type RecordKind } from "@/lib/records/kinds";

import type { Metadata } from "next";

type Props<P> = { params: Promise<P> };

/** Any other kind has no page. */
export async function kindOf({ params }: Props<{ kind: string }>): Promise<RecordKind> {
  const { kind } = await params;
  if (!isRecordKind(kind)) notFound();
  return kind;
}

export async function recordOf(
  props: Props<{ kind: string; id: string }>,
): Promise<{ kind: RecordKind; id: string }> {
  const kind = await kindOf(props);
  const { id } = await props.params;
  if (!isId(id)) notFound();
  return { kind, id };
}

/** The title of a page names the kind of record, never the record: others can see the tab. */
export const titled =
  (name: "title" | "one" | "add" | "edit") =>
  async (props: Props<{ kind: string }>): Promise<Metadata> => ({
    title: t("en", label(await kindOf(props), name)),
  });
