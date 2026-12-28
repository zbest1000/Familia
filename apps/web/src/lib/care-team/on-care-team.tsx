"use client";

import { t } from "@familia/copy";
import { careTeamNamesIn, namesMember } from "@familia/domain";
import { Card, Heading } from "@familia/ui-web";
import Link from "next/link";
import { useEffect, useState } from "react";

import { api } from "@/lib/api";
import { memberPage } from "@/lib/care-team/pages";
import { Phone } from "@/lib/care-team/phone";

import type { RecordKind, SavedRecord } from "@/lib/records/kinds";
import type { CareTeamMember } from "@familia/domain";

/**
 * On the page of a visit or a medication: those of the care team whom it names, with their
 * phone numbers. Nothing if there are none, or if they can't be loaded: the page has the name.
 */
export function OnCareTeam({ kind, record }: { kind: RecordKind; record: SavedRecord }) {
  const [team, setTeam] = useState<CareTeamMember[]>([]);
  const hasNames = careTeamNamesIn(kind, record).length > 0;
  useEffect(() => {
    if (!hasNames) return;
    let isHere = true;
    api.listCareTeam().then(
      (all) => isHere && setTeam(all),
      () => undefined,
    );
    return () => {
      isHere = false;
    };
  }, [hasNames]);

  const named = team.filter((member) => namesMember(kind, record, member));
  if (named.length === 0) return null;
  return (
    <Card className="mt-4">
      <Heading level={2} className="!text-lg">
        {t("en", "careTeam.onIt")}
      </Heading>
      <ul className="mt-1 divide-y divide-ink-200">
        {named.map(({ id, name, phone }) => (
          <li key={id} className="flex flex-wrap items-center gap-x-6 py-1">
            <Link
              href={memberPage(id)}
              className="inline-flex min-h-11 min-w-0 items-center underline"
            >
              <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
            </Link>
            {phone ? <Phone phone={phone} /> : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}
