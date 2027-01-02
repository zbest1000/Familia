// What is new in someone's families, why something about a family was refused, and how the names of
// other people arrive. The website and the phone app both use these.

import { t, type CopyKey } from "@familia/copy";
import { cleanText, shownName, type NoticeKind } from "@familia/domain";

import type { Family, FamilyProblem, Notice } from "@familia/sdk";

/** What to say for each reason of the API. */
export const WHY_NO_FAMILY: Record<FamilyProblem, CopyKey> = {
  text_changed: "family.proposed.textChanged",
  too_many_families: "family.tooMany",
  family_ended: "family.alreadyEnded",
  family_full: "family.full",
  request_declined: "join.declined",
  request_ended: "family.requests.ended",
  creator_must_hand_over: "family.leave.handOverFirst",
  link_not_working: "join.notWorking",
};

/** The notices that the page of a family answers by itself. The others are read one by one. */
export const SHOWN_BY_FAMILY: readonly NoticeKind[] = [
  "request_waiting",
  "handover_offered",
  "joined",
  "now_creator",
];

/** What a notice says if it needs nothing but being read. The others lead to an answer. */
const TO_READ: Partial<Record<NoticeKind, CopyKey>> = {
  joined: "family.news.joined",
  now_creator: "family.news.nowCreator",
  handover_declined: "family.news.offerDeclined",
  blocked_person_joined: "family.news.blockedJoined",
  blocked_person_creator: "family.news.blockedCreator",
};
/** These two say that this person blocked someone. */
const ABOUT_BLOCK: readonly NoticeKind[] = ["blocked_person_joined", "blocked_person_creator"];
/** The same for one that is about no family that this person is in. */
const WITHOUT_FAMILY: Partial<Record<NoticeKind, CopyKey>> = {
  not_accepted: "family.news.notAccepted",
  family_closed: "family.news.closed",
};

export type FamilyNewsItem = {
  /** For a list. */
  id: string;
  text: string;
  /** The same for Home, which others may see: nothing there says that this person blocked someone. */
  textOnHome: string;
  /** The ID of the family that it is about, or the alerts. Null: it leads nowhere. */
  opens: string | null;
  /** The notice that they can mark as read here. Null for what goes once it is answered. */
  noticeId: string | null;
};

/**
 * What is new, in the order in which it is shown. The families must not be older than the notices,
 * or a new one would seem to be about nothing.
 */
export function familyNews({
  families,
  notices,
  alerts,
}: {
  families: Family[];
  notices: Notice[];
  alerts: { unread: number; urgent: boolean };
}): {
  news: FamilyNewsItem[];
  /** Answered already, or about a family that they have left: these can be marked as read by themselves. */
  over: string[];
} {
  const toAnswer: FamilyNewsItem[] = families.flatMap(
    ({ id, name, openRequests: count, offerId, creatorFirstName: creator }) => {
      const asked = count === 1 ? "family.news.request" : "family.news.requests";
      return [
        ...(count ? [{ id: `requests-${id}`, text: t("en", asked, { name, count }) }] : []),
        ...(offerId
          ? [{ id: offerId, text: t("en", "family.news.offer", { name, creator }) }]
          : []),
      ].map((one) => ({ ...one, textOnHome: one.text, opens: id, noticeId: null }));
    },
  );

  const toRead: FamilyNewsItem[] = [];
  const over: string[] = [];
  for (const { id, kind, familyId } of notices.filter(({ seenAt }) => !seenAt)) {
    const family = families.find((one) => one.id === familyId);
    // eslint-disable-next-line security/detect-object-injection -- one of a few names
    const [about, alone] = [TO_READ[kind], WITHOUT_FAMILY[kind]];
    if (alone) {
      const text = t("en", alone);
      toRead.push({ id, text, textOnHome: text, opens: null, noticeId: id });
    } else if (about && family) {
      const text = t("en", about, { name: family.name });
      const textOnHome = ABOUT_BLOCK.includes(kind) ? t("en", "family.news.somethingNew") : text;
      toRead.push({ id, text, textOnHome, opens: family.id, noticeId: id });
    } else if (!isOpen(kind, family)) over.push(id);
  }

  // Not what they are about, nor that one is urgent, because someone else may see the screen.
  // An urgent one is only in the first place.
  const { unread: count, urgent } = alerts;
  const text = t("en", count === 1 ? "family.news.alert" : "family.news.alerts", { count });
  const fromAlerts = count
    ? [{ id: "alerts", text, textOnHome: text, opens: "alerts", noticeId: null }]
    : [];
  const others = [...toAnswer, ...toRead];
  return { news: urgent ? [...fromAlerts, ...others] : [...others, ...fromAlerts], over };
}

const isOpen = (kind: NoticeKind, family: Family | undefined) =>
  (kind === "request_waiting" && Boolean(family?.openRequests)) ||
  (kind === "handover_offered" && Boolean(family?.offerId));

/** What families and the people in them are called in the API's answers. */
const NAMES = new Set(["firstName", "lastName", "creatorFirstName", "familyName", "name"]);
/** The website has the API below `/api`, and the phone asks it directly. */
const ABOUT = ["families", "family", "blocks", "guardians", "sharing"];

/** Read by hand and not with a pattern, so that a long address can never be slow to check. */
function aboutFamilies(url: string): boolean {
  let path = url;
  const scheme = url.startsWith("https://") ? 8 : url.startsWith("http://") ? 7 : 0;
  if (scheme) {
    const slash = url.indexOf("/", scheme);
    if (slash <= scheme) return false;
    path = url.slice(slash);
  }
  if (path.startsWith("/api/")) path = path.slice(4);
  if (!path.startsWith("/")) return false;
  const rest = path.slice(1);
  return ABOUT.some(
    (word) => rest.startsWith(word) && ["/", "?", undefined].includes(rest[word.length]),
  );
}

/**
 * An answer of the API from `url`, with the names of other people and of families ready to be shown,
 * so that no page can forget it. This person's own name isn't among them: they can edit it.
 */
export function shownNamesIn(url: string, json: string): string {
  if (!json || !aboutFamilies(url)) return json;
  try {
    const shown: unknown = JSON.parse(json, (key, value: unknown) => {
      if (typeof value !== "string") return value;
      if (NAMES.has(key)) return shownName(value);
      // Our sentence about an alert, with the sender's name in it.
      return key === "renderedMessage" ? cleanText(value) : value;
    });
    return JSON.stringify(shown);
  } catch {
    // Not from the API. Whoever asked says that it failed.
    return json;
  }
}

/** Whether `shownNamesIn` has anything to do in an answer from there. */
export const isAboutFamilies = (url: string): boolean => aboutFamilies(url);
