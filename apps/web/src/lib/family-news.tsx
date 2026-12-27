"use client";

import { type CopyKey, t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import { api } from "@/lib/api";
import { SECOND_BUTTON } from "@/lib/buttons";
import { useInOrder } from "@/lib/in-order";
import { useOnReturn } from "@/lib/on-return";
import { useRefocus } from "@/lib/refocus";
import { Settled } from "@/lib/settled";
import { whyNotSaved } from "@/lib/why-failed";

import type { NoticeKind } from "@familia/domain";
import type { Family, Notice } from "@familia/sdk";
import type { Route } from "next";

type FamilyNewsState = {
  /** How many this person has not seen, of all, together with unread alerts. */
  unseen: number;
  /** The alerts in the inbox that are not marked as read. */
  alerts: Alerts;
  /** The newest of those. */
  notices: Notice[];
  /** This person's families, never older than the notices. Null until they are loaded. */
  families: Family[] | null;
  /** Marks these as seen. */
  see: (ids: string[]) => Promise<void>;
  /** After an alert was marked as read. */
  countAlerts: () => Promise<void>;
};
type Alerts = { unread: number; urgent: boolean };

const NOTHING = { unseen: 0, notices: [] as Notice[], families: null as Family[] | null };
const NO_ALERTS: Alerts = { unread: 0, urgent: false };
const nothing = () => Promise.resolve();
const NewsContext = createContext<FamilyNewsState>({
  ...NOTHING,
  ...{ alerts: NO_ALERTS, see: nothing, countAlerts: nothing },
});

export const useFamilyNews = () => useContext(NewsContext);

/** Asks for the notices and the alerts on each page, and when the tab is looked at again. */
export function FamilyNewsProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [news, setNews] = useState(NOTHING);
  const [alerts, setAlerts] = useState(NO_ALERTS);
  const ask = useInOrder();
  const askForAlerts = useInOrder();

  const load = useCallback(async () => {
    const isNewest = ask();
    try {
      const { unseen, notices } = await api.listNotices();
      // After the notices, or a new one would seem to be about nothing.
      const families = await api.listFamilies();
      if (!isNewest()) return;
      setNews({ unseen, notices: notices.filter(({ seenAt }) => !seenAt), families });
    } catch {
      // What is known stays. The next page asks again.
    }
  }, [ask]);

  // On its own, so that a new alert shows also if the rest can't be loaded.
  const countAlerts = useCallback(async () => {
    const isNewest = askForAlerts();
    try {
      const found = await api.unreadAlerts();
      if (isNewest()) setAlerts(found);
    } catch {
      // As above.
    }
  }, [askForAlerts]);

  const loadAll = useCallback(() => {
    void load();
    void countAlerts();
  }, [load, countAlerts]);
  useEffect(loadAll, [loadAll, pathname]);
  useOnReturn(loadAll);

  const see = useCallback(
    async (ids: string[]) => {
      await Promise.all(ids.map((id) => api.markNoticeSeen(id)));
      await load();
    },
    [load],
  );
  const value = useMemo(
    () => ({ ...news, unseen: news.unseen + alerts.unread, alerts, see, countAlerts }),
    [news, alerts, see, countAlerts],
  );
  return <NewsContext value={value}>{children}</NewsContext>;
}

/** What a notice says if it needs nothing but being read. The others lead to an answer. */
const TO_READ: Partial<Record<NoticeKind, CopyKey>> = {
  joined: "family.news.joined",
  now_creator: "family.news.nowCreator",
  handover_declined: "family.news.offerDeclined",
  blocked_person_joined: "family.news.blockedJoined",
  blocked_person_creator: "family.news.blockedCreator",
};
/** The same for one that is about no family that this person is in. */
const WITHOUT_FAMILY: Partial<Record<NoticeKind, CopyKey>> = {
  not_accepted: "family.news.notAccepted",
  family_closed: "family.news.closed",
};

/** What is new in this person's families, for Home and the Family page. */
export function FamilyNews() {
  const { notices, families, alerts, see } = useFamilyNews();
  if (!families && alerts.unread === 0) return null;
  // If the families can't be loaded, their notices are not here, and stay new.
  return (
    <News
      notices={families ? notices : []}
      families={families ?? []}
      alerts={alerts}
      see={see}
    />
  );
}

function News({
  notices,
  families,
  alerts,
  see,
}: {
  notices: Notice[];
  families: Family[];
  alerts: Alerts;
  see: (ids: string[]) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLElement>();

  const toAnswer = families.flatMap(({ id, name, openRequests, offerId, creatorFirstName }) => [
    ...(openRequests
      ? [
          {
            id: `requests-${id}`,
            href: `/family/${id}` as Route,
            text: t("en", openRequests === 1 ? "family.news.request" : "family.news.requests", {
              name,
              count: openRequests,
            }),
          },
        ]
      : []),
    ...(offerId
      ? [
          {
            id: offerId,
            href: `/family/${id}` as Route,
            text: t("en", "family.news.offer", { name, creator: creatorFirstName }),
          },
        ]
      : []),
  ]);

  // Not what they are about, nor that one is urgent, because someone else may see the screen.
  // An urgent one is only in the first place.
  const newAlerts = alerts.unread
    ? [
        {
          id: "alerts",
          href: "/inbox" as Route,
          text: t("en", alerts.unread === 1 ? "family.news.alert" : "family.news.alerts", {
            count: alerts.unread,
          }),
        },
      ]
    : [];

  const toRead: { id: string; text: string; href?: Route }[] = [];
  /** Answered already, or about a family that this person has left. Nothing to say. */
  const over: string[] = [];
  for (const { id, kind, familyId } of notices) {
    const family = families.find((one) => one.id === familyId);
    // eslint-disable-next-line security/detect-object-injection -- one of a few names
    const [about, alone] = [TO_READ[kind], WITHOUT_FAMILY[kind]];
    if (alone) toRead.push({ id, text: t("en", alone) });
    else if (about && family) {
      const text = t("en", about, { name: family.name });
      toRead.push({ id, text, href: `/family/${family.id}` as Route });
    } else if (!isOpen(kind, family)) over.push(id);
  }

  const overIds = over.join();
  useEffect(() => {
    // If it fails, the next page tries again.
    if (overIds) see(overIds.split(",")).catch(() => undefined);
  }, [overIds, see]);

  async function onRead(id: string) {
    setBusy(true);
    setError(null);
    try {
      await see([id]);
    } catch (err) {
      setError(whyNotSaved(err, t("en", "family.news.readFailed")));
    }
    setBusy(false);
    refocus();
  }

  const others = [...toAnswer, ...toRead];
  const all = alerts.urgent ? [...newAlerts, ...others] : [...others, ...newAlerts];
  if (all.length === 0) {
    // The last one was read just now, and the keyboard goes on from here.
    return <section ref={area} />;
  }
  return (
    <section ref={area} aria-labelledby="family-news" className="mt-4">
      <Heading
        level={2}
        id="family-news"
        data-focus
        tabIndex={-1}
        className="!text-base outline-none"
      >
        {t("en", "family.news.title")}
      </Heading>
      {error ? (
        <Text role="alert" emphasis="error" className="mt-2 text-sm">
          {error}
        </Text>
      ) : null}
      <ul className="mt-2 space-y-2">
        {all.map(({ id, text, href }) => (
          <li key={id}>
            <Card className="break-words">
              <Text>{text}</Text>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                {href ? (
                  <Link href={href} className="inline-flex min-h-11 items-center underline">
                    {t("en", id === "alerts" ? "family.news.toInbox" : "family.news.open")}
                  </Link>
                ) : null}
                {toRead.some((one) => one.id === id) ? (
                  // A new one when an item goes, because the next one moves to where it was.
                  <Settled key={toRead.length}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onRead(id)}
                      aria-label={`${t("en", "family.news.read")}: ${text}`}
                      className={SECOND_BUTTON}
                    >
                      {t("en", "family.news.read")}
                    </button>
                  </Settled>
                ) : null}
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}

const isOpen = (kind: NoticeKind, family: Family | undefined) =>
  (kind === "request_waiting" && Boolean(family?.openRequests)) ||
  (kind === "handover_offered" && Boolean(family?.offerId));
