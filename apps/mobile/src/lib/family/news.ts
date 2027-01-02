import { familyNews, type FamilyNewsItem } from "@familia/records";

import { api } from "../api";

import type { Family, Notice } from "@familia/sdk";

/** What is there before the families are asked for, so that no notice is newer than they are. */
export type Before = { notices: Notice[]; alerts: { unread: number; urgent: boolean } };

/** Without an answer, nothing is new. What a page is about is there all the same. */
export async function loadBefore(): Promise<Before> {
  const [notices, alerts] = await Promise.all([
    api.listNotices().then(
      (all) => all.notices,
      () => [],
    ),
    api.unreadAlerts().catch(() => ({ unread: 0, urgent: false })),
  ]);
  return { notices, alerts };
}

/** What is new. Notices that are over are marked as seen: there is nothing to say about them. */
export function newsFrom(before: Before, families: Family[]): FamilyNewsItem[] {
  const { news, over } = familyNews({ ...before, families });
  // If it fails, the next page tries again.
  for (const id of over) void api.markNoticeSeen(id).catch(() => undefined);
  return news;
}
