import { t } from "@familia/copy";
import { FAMILY_LIMITS } from "@familia/domain";
import { isNotFound, type Family, type ProposedFamily } from "@familia/sdk";
import { useState } from "react";

import { api } from "../lib/api";
import { whyOf } from "../lib/family/family";
import { loadBefore, newsFrom } from "../lib/family/news";
import { useDates } from "../lib/me/dates";
import { useLoad } from "../lib/use-load";
import { openWebsite, type WebsitePage } from "../lib/website";
import { useGo } from "../navigation/go";
import { Button, Buttons, Empty, Part, Row, Rows, Screen, Text, WhenLoaded } from "../ui";

import { FamilyNews } from "./family/FamilyNews";
import { WordHere, type Word } from "./family/parts";
import { Proposed } from "./family/Proposed";
import { AskFirst } from "./me/parts";

import type { CopyKey } from "@familia/copy";

type Asked = Awaited<ReturnType<typeof api.myJoinRequests>>;

async function loadAll() {
  const before = await loadBefore();
  const [families, asked, proposed] = await Promise.all([
    api.listFamilies(),
    api.myJoinRequests(),
    api.proposedFamilies(),
  ]);
  return { families, asked, proposed, news: newsFrom(before, families) };
}

/** Their families, and what waits for an answer, theirs or someone else's. */
export function FamilyScreen() {
  const loaded = useLoad(loadAll, t("en", "family.loadFailed"));
  const { refresh, data, failed } = loaded;
  const [word, setWord] = useState<Word | null>(null);
  /** What was done, or why not, and then how things are now. */
  async function onDone(said: Omit<Word, "count">) {
    setWord((last) => ({ ...said, count: (last?.count ?? 0) + 1 }));
    await refresh();
  }
  return (
    <Screen
      is="tab"
      kind="family"
      title={t("en", "nav.family")}
      intro={t("en", "family.intro")}
      refresh={refresh}
      parts
    >
      <WordHere word={word} />
      <WhenLoaded of={loaded}>
        {({ families, asked, proposed, news }) => (
          <>
            <FamilyNews news={news} refresh={refresh} />
            <Families families={families} />
            {asked.length > 0 ? <AskedFor asked={asked} onDone={onDone} /> : null}
            {proposed.length > 0 ? <ProposedOnes {...{ proposed, onDone }} /> : null}
          </>
        )}
      </WhenLoaded>
      {/* Not while it loads: they would jump down just when someone reaches for them. */}
      {data || failed ? <Sharing /> : null}
    </Screen>
  );
}

function Families({ families }: { families: Family[] }) {
  const go = useGo();
  const create = t("en", "family.new.title");
  const join = t("en", "join.title");
  if (families.length === 0) {
    return (
      <Empty kind="family" text={t("en", "family.empty")}>
        <Button label={create} onPress={() => go.to("FamilyNew")} />
        <Button look="second" label={join} onPress={() => go.to("FamilyJoin")} />
      </Empty>
    );
  }
  return (
    <Part title={t("en", "family.yours")}>
      <Rows>
        {families.map(({ id, name, isCreator, creatorFirstName }) => (
          <Row
            key={id}
            title={name}
            note={
              isCreator
                ? t("en", "family.one.youManage")
                : t("en", "family.managedBy", { name: creatorFirstName })
            }
            onPress={() => go.to("FamilyOne", { id })}
          />
        ))}
      </Rows>
      {families.length >= FAMILY_LIMITS.familiesPerPerson ? (
        <Text emphasis="secondary">{t("en", "family.tooMany")}</Text>
      ) : (
        <Buttons>
          <Button look="second" label={create} onPress={() => go.to("FamilyNew")} />
          <Button look="second" label={join} onPress={() => go.to("FamilyJoin")} />
        </Buttons>
      )}
    </Part>
  );
}

type OnDone = (said: Omit<Word, "count">) => Promise<void>;

/** Requests of theirs that nobody has answered yet. */
function AskedFor({ asked, onDone }: { asked: Asked; onDone: OnDone }) {
  const { date } = useDates();
  return (
    <Part title={t("en", "family.asked.title")}>
      <Rows>
        {asked.map(({ id, familyName: name, expiresAt }) => (
          <Row
            key={id}
            title={name}
            note={[t("en", "family.asked.until", { date: date(expiresAt) })]}
            beside={
              <AskFirst
                compact
                open={t("en", "family.asked.cancel")}
                label={`${t("en", "family.asked.cancel")}: ${name}`}
                title={t("en", "family.asked.cancel.title")}
                text={t("en", "family.asked.cancel.does")}
                yes={t("en", "family.asked.cancel")}
                no={t("en", "family.asked.keep")}
                look="main"
                why={whyOf(t("en", "family.asked.cancelFailed"))}
                onYes={async () => {
                  try {
                    await api.cancelJoinRequest(id);
                  } catch (err) {
                    // Someone has answered it, or it has run out.
                    if (!isNotFound(err)) throw err;
                    return onDone({ problem: t("en", "family.requests.ended") });
                  }
                  return onDone({ done: t("en", "family.asked.cancelled") });
                }}
              />
            }
          />
        ))}
      </Rows>
    </Part>
  );
}

/** What an invite began before there were families. */
function ProposedOnes({ proposed, onDone }: { proposed: ProposedFamily[]; onDone: OnDone }) {
  return (
    <Part title={t("en", "family.proposed.title")}>
      <Text>{t("en", "family.proposed.intro")}</Text>
      {proposed.map((family) => (
        <Proposed key={family.id} family={family} onDone={onDone} />
      ))}
    </Part>
  );
}

const SHARING: { page: WebsitePage; title: CopyKey; about: CopyKey }[] = [
  { page: "/family/sharing", title: "sharing.title", about: "sharing.about" },
  { page: "/family/shared", title: "shared.title", about: "shared.about" },
];

/** Both are only on the website for now. */
const Sharing = () => (
  <Rows>
    {SHARING.map(({ page, title, about }) => (
      <Row
        key={page}
        title={t("en", title)}
        note={t("en", about)}
        role="link"
        opensWebsite
        onPress={() => void openWebsite(page)}
      />
    ))}
  </Rows>
);
