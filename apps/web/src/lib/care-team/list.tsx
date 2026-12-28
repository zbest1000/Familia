"use client";

import { t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import { MAIN_LINK } from "@/lib/buttons";
import { memberPage, NEW } from "@/lib/care-team/pages";
import { Phone } from "@/lib/care-team/phone";
import { LoadFailed } from "@/lib/load-failed";
import { KindHead } from "@/lib/record-looks";

import type { CareTeamMember } from "@familia/domain";

export function CareTeamList() {
  const [team, setTeam] = useState<CareTeamMember[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setFailed(false);
    try {
      setTeam(await api.listCareTeam());
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => void load(), [load]);

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <KindHead kind="careTeam">
        <Heading level={1}>{t("en", "careTeam.title")}</Heading>
        <Text emphasis="secondary" className="mt-1">
          {t("en", "careTeam.intro")}
        </Text>
        <Link href={NEW} className={`mt-4 ${MAIN_LINK}`}>
          {t("en", "careTeam.add")}
        </Link>
      </KindHead>
      {failed ? (
        <LoadFailed
          className="mt-6"
          message={t("en", "careTeam.loadFailed")}
          onRetry={() => void load()}
        />
      ) : !team || team.length === 0 ? (
        <Text emphasis="secondary" className="mt-6">
          {t("en", team ? "careTeam.none" : "state.loading")}
        </Text>
      ) : (
        <Card className="mt-6 overflow-hidden !p-0">
          <ul className="divide-y divide-ink-200">
            {team.map((member) => (
              <li key={member.id}>
                <Item member={member} />
              </li>
            ))}
          </ul>
        </Card>
      )}
    </main>
  );
}

function Item({
  member: { id, name, role, practice, phone, isPrimary },
}: {
  member: CareTeamMember;
}) {
  const about = [isPrimary ? t("en", "careTeam.primary") : null, role, practice].filter(Boolean);
  return (
    <>
      <Link
        href={memberPage(id)}
        className="flex min-h-11 flex-col justify-center px-4 py-3 -outline-offset-4 hover:bg-ink-50"
      >
        <span className="font-semibold underline [overflow-wrap:anywhere]">{name}</span>
        {about.length > 0 ? (
          <span className="text-sm [overflow-wrap:anywhere]">{about.join(" · ")}</span>
        ) : null}
      </Link>
      {phone ? (
        <div className="px-4 pb-3">
          <Phone phone={phone} />
        </div>
      ) : null}
    </>
  );
}
