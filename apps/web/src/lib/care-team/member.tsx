"use client";

import { type CopyKey, t } from "@familia/copy";
import { recordsNaming, webAddress } from "@familia/domain";
import { isNotFound, mayHaveWorked } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import { AskFirst } from "@/lib/ask-first";
import { MAIN_LINK } from "@/lib/buttons";
import { draftKey, editPage, LIST, memberPage } from "@/lib/care-team/pages";
import { Phone } from "@/lib/care-team/phone";
import { useMember } from "@/lib/care-team/use-member";
import { useDates } from "@/lib/dates";
import { useDraft } from "@/lib/drafts";
import { LoadFailed } from "@/lib/load-failed";
import { KindHead } from "@/lib/record-looks";
import { CALLS } from "@/lib/records/calls";
import { RecordItem } from "@/lib/records/record-list";
import { useSaving } from "@/lib/saving";

import type { SavedRecord } from "@/lib/records/kinds";
import type { CareTeamMember } from "@familia/domain";

export function MemberPage({ id }: { id: string }) {
  const { loaded, retry } = useMember(id);
  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      {/* The same one before and after loading, because it has the focus. */}
      <KindHead kind="careTeam">
        <Heading level={1} className="[overflow-wrap:anywhere]">
          {loaded.is === "here" ? loaded.member.name : t("en", "careTeam.one")}
        </Heading>
      </KindHead>
      {loaded.is === "here" ? (
        <Details member={loaded.member} />
      ) : loaded.is === "failed" ? (
        <LoadFailed className="mt-6" message={t("en", "careTeam.loadFailed")} onRetry={retry} />
      ) : (
        <Text emphasis="secondary" className="mt-4">
          {t("en", loaded.is === "gone" ? "careTeam.notFound" : "state.loading")}
        </Text>
      )}
      <Link href={LIST} className="mt-6 inline-flex min-h-11 items-center underline">
        {t("en", "careTeam.all")}
      </Link>
    </main>
  );
}

function Details({ member }: { member: CareTeamMember }) {
  const { day } = useDates();
  const { id, role, practice, phone, address, notes, isPrimary, createdAt } = member;
  // Once more, because it becomes a link.
  const portal = member.portalUrl && webAddress(member.portalUrl);
  return (
    <>
      {isPrimary ? (
        <Text emphasis="secondary" className="mt-1">
          {t("en", "careTeam.primary")}
        </Text>
      ) : null}
      <Card className="mt-6">
        <dl className="space-y-3">
          <Known name="careTeam.role">{role}</Known>
          <Known name="careTeam.practice">{practice}</Known>
          <Known name="careTeam.phone">{phone ? <Phone phone={phone} /> : null}</Known>
          <Known name="careTeam.address">{address}</Known>
          <Known name="careTeam.portalUrl">
            {portal ? (
              <a
                // eslint-disable-next-line no-restricted-syntax -- not a page of ours
                href={portal}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center underline"
              >
                <span className="min-w-0">
                  {t("en", "careTeam.portalUrl.open", { site: new URL(portal).host })}
                </span>
              </a>
            ) : null}
          </Known>
          <Known name="field.notes">{notes}</Known>
          <Known name="record.added">{day(createdAt)}</Known>
        </dl>
      </Card>
      <div className="mt-4 flex flex-wrap gap-3">
        <Link href={editPage(id)} className={MAIN_LINK}>
          {t("en", "record.change")}
        </Link>
        <Remove id={id} />
      </div>
      <Records member={member} />
    </>
  );
}

function Known({ name, children }: { name: CopyKey; children: ReactNode }) {
  if (!children) return null;
  return (
    <div>
      <dt className="text-sm text-ink-600">{t("en", name)}</dt>
      <dd className="whitespace-pre-wrap [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function Remove({ id }: { id: string }) {
  const router = useRouter();
  const { begin, end, isHere, tell } = useSaving(`page:${draftKey(id)}`);
  const [, , forget] = useDraft<unknown>(draftKey(id), null);

  async function onRemove(): Promise<string | null> {
    if (!begin()) return null;
    const wasOnline = navigator.onLine;
    try {
      await api.deleteCareTeamMember(id);
    } catch (err) {
      // Gone already is what they want.
      if (!isNotFound(err)) {
        end(false);
        const isUnsure = wasOnline && mayHaveWorked(err);
        if (!isHere()) {
          const page = { href: memberPage(id), name: t("en", "left.record.page") };
          const text = t("en", isUnsure ? "left.removal.unsure" : "left.removal.failed");
          tell({ failed: true, text, page });
        }
        if (isUnsure) return t("en", "careTeam.remove.unsure");
        throw err;
      }
    }
    forget();
    end(true);
    tell({ text: t("en", "left.removal.done") });
    if (isHere()) router.replace(LIST);
    return null;
  }

  return (
    <AskFirst
      open={t("en", "record.remove")}
      title={t("en", "careTeam.remove.title")}
      yes={t("en", "record.removeYes")}
      no={t("en", "record.removeNo")}
      failed={t("en", "record.removeFailed")}
      onYes={onRemove}
    >
      <Text>{t("en", "careTeam.remove.about")}</Text>
    </AskFirst>
  );
}

type Found = { visits: SavedRecord[]; medications: SavedRecord[] };

/** The visits and medications that say this name, without the sensitive ones. */
function Records({ member }: { member: CareTeamMember }) {
  const [found, setFound] = useState<Found | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setFailed(false);
    try {
      const [visits, medications] = await Promise.all([
        CALLS.visits.list(),
        CALLS.medications.list(),
      ]);
      setFound({
        visits: recordsNaming("visits", visits, member),
        medications: recordsNaming("medications", medications, member),
      });
    } catch {
      setFailed(true);
    }
  }, [member]);
  useEffect(() => void load(), [load]);

  const isNone = found && found.visits.length + found.medications.length === 0;
  return (
    <section aria-labelledby="records-title" className="mt-8">
      <Heading level={2} id="records-title" className="!text-xl">
        {t("en", "careTeam.records")}
      </Heading>
      <Text emphasis="secondary" className="mt-1 text-sm">
        {t("en", "careTeam.records.about")}
      </Text>
      {/* Whether or not there are any. If it came and went, it would say that there are. */}
      <Text emphasis="secondary" className="mt-1 text-sm">
        {t("en", "careTeam.records.sensitive")}
      </Text>
      {failed ? (
        <LoadFailed
          className="mt-3"
          message={t("en", "careTeam.records.failed")}
          onRetry={() => void load()}
        />
      ) : !found || isNone ? (
        <Text emphasis="secondary" className="mt-3">
          {t("en", found ? "careTeam.records.none" : "state.loading")}
        </Text>
      ) : (
        <Card className="mt-3 overflow-hidden !p-0">
          <ul className="divide-y divide-ink-200">
            {(["visits", "medications"] as const).flatMap((kind) =>
              // eslint-disable-next-line security/detect-object-injection -- one of two names
              found[kind].map((record) => (
                <li key={record.id}>
                  <RecordItem kind={kind} record={record} />
                </li>
              )),
            )}
          </ul>
        </Card>
      )}
    </section>
  );
}
