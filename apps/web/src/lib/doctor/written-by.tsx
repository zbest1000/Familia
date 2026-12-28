"use client";

import { t } from "@familia/copy";
import { useEffect, useState } from "react";

import { api } from "@/lib/api";

/** On the page of a record that came from a visit share: the name that the writer typed. */
export function WrittenBy({ id }: { id: string }) {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    let isHere = true;
    // Without it, the page still says that a clinician wrote it.
    void api.doctorOfRecord(id).then(
      (found) => isHere && setName(found),
      () => undefined,
    );
    return () => {
      isHere = false;
    };
  }, [id]);
  if (name === null) return null;
  return (
    <div>
      <dt className="text-sm text-ink-600">{t("en", "doctor.record.by")}</dt>
      <dd className="[overflow-wrap:anywhere]">{t("en", "doctor.inbox.from", { name })}</dd>
    </div>
  );
}
