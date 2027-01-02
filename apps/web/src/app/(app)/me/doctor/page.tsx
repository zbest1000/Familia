"use client";

import { t } from "@familia/copy";
import { doctorSectionInWords } from "@familia/records";
import { isNotFound } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import { AskFirst } from "@/lib/ask-first";
import { MAIN_LINK, SECOND_BUTTON } from "@/lib/buttons";
import { useDates } from "@/lib/dates";
import { Handover } from "@/lib/doctor/handover";
import { useFreshAuth } from "@/lib/fresh-auth";
import { LinkList } from "@/lib/link-list";
import { LoadFailed } from "@/lib/load-failed";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { whyNotSaved } from "@/lib/why-failed";

import type { DoctorShare, DoctorShares, DoctorShareSecret } from "@familia/domain";

/** What the person shows to doctors now, and what they showed before. */
export default function DoctorSharesPage() {
  const { withFreshAuth, freshAuthDialog } = useFreshAuth();
  const { area, refocus } = useRefocus<HTMLElement>();
  const [data, setData] = useState<DoctorShares | null>(null);
  const [failed, setFailed] = useState(false);
  /** Only here, until it is closed or the page is left. */
  const [secret, setSecret] = useState<DoctorShareSecret | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setData(await api.doctorShares());
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => void load(), [load]);

  async function onShow(id: string) {
    const opener = document.activeElement;
    setBusy(true);
    setSaid(null);
    setError(null);
    let isShown = false;
    try {
      const shown = await withFreshAuth(() => api.showDoctorShare(id));
      if (shown) {
        isShown = true;
        setSecret(shown.result);
      }
    } catch (err) {
      const isGone = isNotFound(err);
      setError(
        isGone ? t("en", "doctor.ready.gone") : whyNotSaved(err, t("en", "doctor.ready.failed")),
      );
      if (isGone) await load();
    }
    setBusy(false);
    refocus(isShown ? null : opener);
  }

  async function onEnd(id: string) {
    setSaid(null);
    await api.endDoctorShare(id);
    setSecret(null);
    setSaid(t("en", "doctor.share.end.done"));
    await load();
    refocus();
  }

  function onClose() {
    setSecret(null);
    setSaid(null);
    refocus();
  }

  const open = data?.shares.filter(({ state }) => state === "open") ?? [];
  const past = data?.shares.filter(({ state }) => state !== "open") ?? [];
  const waiting = data?.waiting ?? 0;
  return (
    <main ref={area} className="mx-auto max-w-2xl px-4 py-8">
      {secret ? <Handover secret={secret} onClose={onClose} /> : null}
      <Heading
        level={1}
        {...(!secret && !said && { "data-focus": true })}
        tabIndex={-1}
        className={`outline-none ${secret ? "mt-8" : ""}`}
      >
        {t("en", "doctor.title")}
      </Heading>
      <Text className="mt-2">{t("en", "doctor.intro")}</Text>
      <Said>{said}</Said>
      <Said failed>{error}</Said>
      <Link href="/me/doctor/new" className={`mt-4 ${MAIN_LINK}`}>
        {t("en", "doctor.new")}
      </Link>
      {failed ? (
        <LoadFailed
          className="mt-6"
          message={t("en", "doctor.loadFailed")}
          onRetry={() => void load()}
        />
      ) : null}
      {!data && !failed ? <Text className="mt-6">{t("en", "state.loading")}</Text> : null}
      {data ? (
        <>
          <LinkList
            items={[
              { href: "/me/doctor/notes", name: "doctor.inbox", about: "doctor.inbox.about" },
            ]}
          />
          {waiting > 0 ? (
            <Text className="mt-2 font-medium">
              {waiting === 1
                ? t("en", "doctor.inbox.waiting.one")
                : t("en", "doctor.inbox.waiting.many", { count: waiting })}
            </Text>
          ) : null}
          <Heading level={2} className="mt-8 !text-xl">
            {t("en", "doctor.shares")}
          </Heading>
          {open.length === 0 ? <Text className="mt-2">{t("en", "doctor.shares.none")}</Text> : null}
          <ul className="mt-3 flex flex-col gap-4">
            {open.map((share) => (
              <li key={share.id}>
                <OpenShare share={share} busy={busy} onShow={onShow} onEnd={onEnd} />
              </li>
            ))}
          </ul>
          {past.length > 0 ? (
            <>
              <Heading level={2} className="mt-8 !text-xl">
                {t("en", "doctor.shares.past")}
              </Heading>
              <Card className="mt-3 !p-0">
                <ul className="divide-y divide-ink-200">
                  {past.map((share) => (
                    <li key={share.id} className="px-4 py-3">
                      <PastShare share={share} />
                    </li>
                  ))}
                </ul>
              </Card>
            </>
          ) : null}
        </>
      ) : null}
      {freshAuthDialog}
    </main>
  );
}

function Openings({ share: { openings, lastOpenedAt } }: { share: DoctorShare }) {
  const { moment } = useDates();
  if (openings === 0 || !lastOpenedAt) {
    return <Text className="text-sm">{t("en", "doctor.share.openings.none")}</Text>;
  }
  const time = moment(lastOpenedAt);
  return (
    <Text className="text-sm">
      {openings === 1
        ? t("en", "doctor.share.openings.one", { time })
        : t("en", "doctor.share.openings.many", { count: openings, time })}
    </Text>
  );
}

function OpenShare({
  share,
  busy,
  onShow,
  onEnd,
}: {
  share: DoctorShare;
  busy: boolean;
  onShow: (id: string) => Promise<void>;
  onEnd: (id: string) => Promise<void>;
}) {
  const { moment } = useDates();
  const { id, sections, sensitive, createdAt, expiresAt } = share;
  const time = moment(createdAt);
  return (
    <Card className="flex flex-col items-start gap-3">
      <div>
        <Text className="font-medium">
          {t("en", "doctor.share.until", { time: moment(expiresAt) })}
        </Text>
        <Text emphasis="secondary" className="text-sm">
          {t("en", "doctor.share.made", { time })}
        </Text>
      </div>
      <ul className="list-disc pl-5 text-sm">
        {sections.map((section) => (
          <li key={section}>{doctorSectionInWords(section)}</li>
        ))}
        {sensitive > 0 ? (
          <li>
            {sensitive === 1
              ? t("en", "doctor.share.sensitive.one")
              : t("en", "doctor.share.sensitive.many", { count: sensitive })}
          </li>
        ) : null}
      </ul>
      <Openings share={share} />
      <button
        type="button"
        disabled={busy}
        aria-label={t("en", "doctor.share.showOf", { time })}
        onClick={() => void onShow(id)}
        className={SECOND_BUTTON}
      >
        {t("en", "doctor.share.show")}
      </button>
      <AskFirst
        open={t("en", "doctor.share.end")}
        label={t("en", "doctor.share.endOf", { time })}
        title={t("en", "doctor.share.end.sure")}
        yes={t("en", "doctor.share.end")}
        no={t("en", "doctor.share.end.no")}
        failed={t("en", "doctor.share.end.failed")}
        onYes={() => onEnd(id)}
      >
        <Text className="text-sm">{t("en", "doctor.share.end.means")}</Text>
      </AskFirst>
    </Card>
  );
}

function PastShare({ share }: { share: DoctorShare }) {
  const { moment } = useDates();
  const { state, createdAt, expiresAt } = share;
  return (
    <>
      <Text className="font-medium">
        {t("en", "doctor.share.made", { time: moment(createdAt) })}
      </Text>
      <Text className="text-sm">
        {state === "locked"
          ? t("en", "doctor.share.locked")
          : state === "ended"
            ? t("en", "doctor.share.ended")
            : t("en", "doctor.share.expired", { time: moment(expiresAt) })}
      </Text>
      <Openings share={share} />
    </>
  );
}
