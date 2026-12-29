"use client";

import { t } from "@familia/copy";
import { useEffect, useState } from "react";

import { api } from "@/lib/api";

/** The name that the writer of a record from a visit share typed. */
function useWriter(id: string): string | null {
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
  return name;
}

/** On the page of such a record. */
export function WrittenBy({ id }: { id: string }) {
  const name = useWriter(id);
  if (name === null) return null;
  return (
    <div>
      <dt className="text-sm text-ink-600">{t("en", "doctor.record.by")}</dt>
      <dd className="[overflow-wrap:anywhere]">{t("en", "doctor.inbox.from", { name })}</dd>
    </div>
  );
}

/** In a list, below the line that says that a clinician wrote it, not verified. */
export function WriterName({ id }: { id: string }) {
  const name = useWriter(id);
  if (name === null) return null;
  return <p className="text-sm text-ink-600">{t("en", "doctor.record.nameGiven", { name })}</p>;
}
