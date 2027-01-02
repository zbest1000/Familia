import { t } from "@familia/copy";
import { useState } from "react";

import { api } from "../../lib/api";
import { loadBefore, newsFrom } from "../../lib/family/news";
import { useLoad } from "../../lib/use-load";
import { openWebsite } from "../../lib/website";
import { whyNotSurelySaved } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import { Button, Buttons, Note, Part, Problem, Text } from "../../ui";

import type { FamilyNewsItem } from "@familia/records";

/** On the Family page: each with the way to it, or with "Got it". */
export function FamilyNews({
  news,
  refresh,
}: {
  news: FamilyNewsItem[];
  refresh: () => Promise<void>;
}) {
  const go = useGo();
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ id: string; text: string } | null>(null);
  if (news.length === 0) return null;

  async function onRead(id: string) {
    setBusy(id);
    setProblem(null);
    try {
      await api.markNoticeSeen(id);
      await refresh();
    } catch (err) {
      const text = t("en", "family.news.readFailed");
      setProblem({ id, text: whyNotSurelySaved(err, { failed: text, unsure: text }) });
    }
    setBusy(null);
  }

  return (
    <Part title={t("en", "family.news.title")}>
      {news.map(({ id, text, opens, noticeId }) => {
        const open = t("en", opens === "alerts" ? "family.news.toInbox" : "family.news.open");
        const read = t("en", "family.news.read");
        return (
          <Note key={id}>
            <Text>{text}</Text>
            <Buttons>
              {opens ? (
                <Button
                  look="second"
                  label={open}
                  accessibilityLabel={`${open}: ${text}`}
                  role={opens === "alerts" ? "link" : "button"}
                  {...(opens === "alerts" && {
                    accessibilityHint: t("en", "phone.onWebsite.hint"),
                  })}
                  onPress={() =>
                    opens === "alerts"
                      ? void openWebsite("/inbox")
                      : go.to("FamilyOne", { id: opens })
                  }
                />
              ) : null}
              {noticeId ? (
                <Button
                  look="quiet"
                  label={read}
                  accessibilityLabel={`${read}: ${text}`}
                  busy={busy === noticeId}
                  onPress={() => void onRead(noticeId)}
                />
              ) : null}
            </Buttons>
            <Problem text={problem?.id === noticeId ? problem.text : null} />
          </Note>
        );
      })}
    </Part>
  );
}

/** So many lines on Home, or the first one and how many more there are. */
const MOST_LINES = 2;

/** On Home: that there is something, and the way to it. Nothing if nobody knows. */
export function FamilyNewsOnHome() {
  const go = useGo();
  const { data } = useLoad(async () => {
    const before = await loadBefore();
    return newsFrom(before, await api.listFamilies());
  });
  if (!data || data.length === 0) return null;
  const lines =
    data.length <= MOST_LINES
      ? data.map(({ text }) => text)
      : [data[0]?.text, t("en", "phone.family.news.more", { count: data.length - 1 })];
  return (
    <Note>
      {lines.map((line, at) => (
        <Text key={at}>{line}</Text>
      ))}
      <Button
        look="second"
        compact
        label={t("en", "family.one.back")}
        onPress={() => go.to("Family")}
      />
    </Note>
  );
}
