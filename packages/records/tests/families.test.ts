import { t } from "@familia/copy";
import { expect, it } from "vitest";

import { familyNews, shownNamesIn, WHY_NO_FAMILY } from "../src/index.js";

import type { NoticeKind } from "@familia/domain";
import type { Family, Notice } from "@familia/sdk";

const RIVERA: Family = {
  ...{ id: "f1", name: "Rivera", isCreator: true, creatorFirstName: "Ana" },
  ...{ openRequests: 0, offerId: null, offeredToUserId: null },
};
const LIND: Family = { ...RIVERA, id: "f2", name: "Lind", isCreator: false, openRequests: null };
const NONE = { unread: 0, urgent: false };
const notice = (kind: NoticeKind, familyId: string | null = "f1", id: string = kind): Notice => ({
  ...{ id, kind, familyId, createdAt: "2026-05-01T00:00:00Z", seenAt: null },
});
const textsOf = (found: ReturnType<typeof familyNews>) => found.news.map(({ text }) => text);

it("what can be answered comes before what is only read, and alerts come last", () => {
  const found = familyNews({
    families: [
      { ...RIVERA, openRequests: 1 },
      { ...LIND, offerId: "o1" },
    ],
    notices: [notice("joined", "f2"), notice("family_closed", null)],
    alerts: { unread: 2, urgent: false },
  });
  expect(textsOf(found)).toEqual([
    "Someone asked to join Rivera.",
    "Ana asks you to take over Lind.",
    "You're now in Lind.",
    "A family you were in was closed.",
    "You have 2 new alerts.",
  ]);
  expect(found.news.map(({ opens }) => opens)).toEqual(["f1", "f2", "f2", null, "alerts"]);
  // Only what has nothing to answer can be marked as read.
  expect(found.news.map(({ noticeId }) => noticeId)).toEqual([
    null,
    null,
    "joined",
    "family_closed",
    null,
  ]);
});

it("an urgent alert comes first and says no more than any other", () => {
  const families = [{ ...RIVERA, openRequests: 3 }];
  const found = familyNews({ families, notices: [], alerts: { unread: 1, urgent: true } });
  expect(textsOf(found)).toEqual(["You have a new alert.", "3 people asked to join Rivera."]);
});

it("a notice that is answered already, or about a family that they left, is over", () => {
  const found = familyNews({
    families: [{ ...RIVERA, openRequests: 1 }],
    notices: [
      notice("request_waiting"),
      notice("handover_offered"),
      notice("now_creator", "gone"),
      { ...notice("joined"), seenAt: "2026-05-02T00:00:00Z" },
    ],
    alerts: NONE,
  });
  // The open request is said by the family itself.
  expect(textsOf(found)).toEqual(["Someone asked to join Rivera."]);
  expect(found.over).toEqual(["handover_offered", "now_creator"]);
});

it("there is a sentence for each reason of the API", () => {
  for (const key of Object.values(WHY_NO_FAMILY)) expect(t("en", key)).not.toBe("");
});

it("names of others arrive ready to be shown, and nothing else changes", () => {
  const nasty = "A\u202Ena";
  const json = JSON.stringify([{ firstName: nasty, name: nasty, id: nasty }]);
  const shown = (path: string) =>
    JSON.parse(shownNamesIn(`https://api.test${path}`, json)) as Record<string, string>[];
  expect(shown("/api/families")[0]).toEqual({ firstName: "Ana", name: "Ana", id: nasty });
  expect(shown("/api/families/f1/people")[0]?.firstName).toBe("Ana");
  // The phone asks the API without "/api".
  expect(shown("/families/f1/people")[0]?.firstName).toBe("Ana");
  // Their own name: they can edit it.
  expect(shown("/api/users/me")[0]?.firstName).toBe(nasty);
  expect(shown("/users/families")[0]?.firstName).toBe(nasty);
  expect(shownNamesIn("https://api.test/api/families", "<html>")).toBe("<html>");
});

it("Home never says that this person blocked someone, and the page of their families does", () => {
  const { news } = familyNews({
    families: [RIVERA],
    notices: [notice("blocked_person_joined"), notice("blocked_person_creator"), notice("joined")],
    alerts: NONE,
  });
  const neutral = t("en", "family.news.somethingNew");
  expect(news.map(({ textOnHome }) => textOnHome)).toEqual([
    neutral,
    neutral,
    t("en", "family.news.joined", { name: "Rivera" }),
  ]);
  expect(news[0]?.text).toBe(t("en", "family.news.blockedJoined", { name: "Rivera" }));
});
