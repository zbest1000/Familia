import { t } from "@familia/copy";
import Link from "next/link";

import { MAIN_LINK } from "@/lib/buttons";
import { checkPage } from "@/lib/connect/pages";

import type { RecordKind, SavedRecord } from "@/lib/records/kinds";

/** On the page of a record that came from another system and waits to be checked. */
export const CheckLink = ({ kind, record }: { kind: RecordKind; record: SavedRecord }) =>
  record.source === "fhir_import_pending" ? (
    <p className="mt-4">
      <Link href={checkPage(kind, record.id)} className={MAIN_LINK}>
        {t("en", "connect.check.goOne")}
      </Link>
    </p>
  ) : null;
