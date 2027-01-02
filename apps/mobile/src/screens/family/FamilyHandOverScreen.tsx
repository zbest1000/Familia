import { t } from "@familia/copy";
import { isNotFound, mayHaveWorked, type FamilyPerson } from "@familia/sdk";
import { useState } from "react";
import { View } from "react-native";

import { api } from "../../lib/api";
import {
  ageInWords,
  fullName,
  orHasLeft,
  orNotManager,
  useFamily,
  whyOf,
  type OneFamily,
  type Truth,
} from "../../lib/family/family";
import { sayNext } from "../../lib/say-next";
import { useGo } from "../../navigation/go";
import { AskSheet, Button, OneChoice, Problem, Screen, Text, WhenLoaded } from "../../ui";
import { AskFirst } from "../me/parts";

import { Gone, OnlyWithFamilies, styles, WordHere, type Word } from "./parts";

import type { ScreenProps } from "../../features/types";

/** Asking someone in the family to manage it. They have to accept. */
export const FamilyHandOverScreen = ({ route: { params } }: ScreenProps<{ id: string }>) => (
  <OnlyWithFamilies>
    <HandOver key={params.id} id={params.id} />
  </OnlyWithFamilies>
);

function HandOver({ id }: { id: string }) {
  const { loaded, wasIn, whyMissing } = useFamily(id);
  const { data, refresh } = loaded;
  const [word, setWord] = useState<Word | null>(null);
  if (data && !data.all?.family.isCreator) {
    const why = data.all ? "family.one.notManager" : wasIn() ? "family.one.notAnyMore" : null;
    return <Gone why={t("en", why ?? "family.one.gone")} />;
  }
  async function onDone(said: Omit<Word, "count">) {
    setWord((last) => ({ ...said, count: (last?.count ?? 0) + 1 }));
    await refresh();
  }
  return (
    <Screen
      intro={data ? t("en", "phone.family.handOver.intro") : undefined}
      refresh={refresh}
      parts
    >
      <WordHere word={word} />
      <WhenLoaded of={loaded}>
        {({ all }) => all && <Who {...{ all, onDone, whyMissing }} />}
      </WhenLoaded>
    </Screen>
  );
}

type Given = {
  all: OneFamily;
  onDone: (said: Omit<Word, "count">) => Promise<void>;
  whyMissing: (err: unknown, truth: Truth) => Promise<string | null>;
};

function Who({ all: { family, people }, onDone, whyMissing }: Given) {
  const members = people.filter(({ state }) => state === "member");
  const asked = members.find(({ userId }) => userId === family.offeredToUserId);
  // Someone with a block between them can't take over.
  const able = members.filter(({ age, userId }) => age !== null && userId !== asked?.userId);
  return (
    <>
      {asked ? <Waiting {...{ family, asked, onDone, whyMissing }} /> : null}
      {able.length > 0 ? (
        <Ask key={family.offeredToUserId} {...{ family, asked, able, onDone, whyMissing }} />
      ) : asked ? null : (
        <Text>{t("en", "phone.family.handOver.nobody")}</Text>
      )}
    </>
  );
}

type About = Omit<Given, "all"> & { family: OneFamily["family"] };

/** They were asked, and haven't answered yet. */
function Waiting({ family, asked, onDone, whyMissing }: About & { asked: FamilyPerson }) {
  const { firstName: name } = asked;
  const failed = t("en", "family.takeBack.failed");
  return (
    <View style={styles.part}>
      <Text>{t("en", "family.handOver.waiting", { name })}</Text>
      <AskFirst
        open={t("en", "family.takeBack")}
        title={t("en", "family.takeBack.title", { name })}
        text={t("en", "family.takeBack.does", { name })}
        yes={t("en", "family.takeBack")}
        no={t("en", "action.cancel")}
        look="main"
        why={whyOf(failed)}
        onYes={async () => {
          try {
            await api.takeBackFamilyOffer(family.id);
          } catch (err) {
            // They said no meanwhile, or have left.
            const over = orNotManager(({ family: { offeredToUserId } }) =>
              offeredToUserId ? failed : t("en", "family.takeBack.done", { name }),
            );
            return onDone({ problem: await whyMissing(err, over) });
          }
          return onDone({ done: t("en", "family.takeBack.done", { name }) });
        }}
      />
    </View>
  );
}

function Ask({
  family,
  asked,
  able,
  onDone,
  whyMissing,
}: About & { asked: FamilyPerson | undefined; able: FamilyPerson[] }) {
  const go = useGo();
  const [userId, setUserId] = useState<string>();
  const [isMissing, setMissing] = useState(false);
  const [isOpen, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ text: string; isUnsure: boolean } | null>(null);
  const person = able.find((one) => one.userId === userId);
  const name = person?.firstName ?? "";
  const failed = t("en", "family.handOver.failed");

  async function onAsk() {
    if (!person) return;
    setBusy(true);
    setProblem(null);
    try {
      await api.offerFamily(family.id, person.userId);
      sayNext(t("en", "family.handOver.done", { name }));
      go.back();
    } catch (err) {
      if (isNotFound(err)) {
        const why = await whyMissing(
          err,
          orHasLeft(person, () => failed),
        ).catch(() => failed);
        setOpen(false);
        await onDone({ problem: why });
      } else setProblem({ text: whyOf(failed)(err), isUnsure: mayHaveWorked(err) });
    }
    setBusy(false);
  }

  return (
    <View style={styles.part}>
      {asked ? <Text>{t("en", "family.handOver.instead", { name: asked.firstName })}</Text> : null}
      <OneChoice
        label={t("en", "family.handOver.who")}
        choices={able.map((one) => ({
          value: one.userId,
          label: `${fullName(one)}, ${ageInWords(one.age ?? 0)}`,
        }))}
        stacked
        value={userId}
        onChange={(next) => {
          setUserId(next);
          setMissing(false);
        }}
      />
      <Problem text={isMissing ? t("en", "phone.family.handOver.choose") : null} />
      <Button
        label={t("en", "phone.family.handOver.yes")}
        onPress={() => {
          setProblem(null);
          if (person) setOpen(true);
          else setMissing(true);
        }}
      />
      <AskSheet
        isOpen={isOpen && person !== undefined}
        title={t("en", "family.handOver.title", { name })}
        text={t("en", "family.handOver.does", { name })}
        yes={t("en", "phone.family.handOver.yes")}
        no={t("en", "action.cancel")}
        look="main"
        busy={busy}
        problem={problem?.text ?? null}
        isUnsure={problem?.isUnsure ?? false}
        onYes={() => void onAsk()}
        onNo={() => setOpen(false)}
      />
    </View>
  );
}
