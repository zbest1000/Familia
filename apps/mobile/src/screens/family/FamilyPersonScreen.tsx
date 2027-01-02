import { t } from "@familia/copy";
import { useState } from "react";
import { View } from "react-native";

import { api } from "../../lib/api";
import {
  ageInWords,
  fullName,
  orHasLeft,
  useFamily,
  whyOf,
  type OneFamily,
} from "../../lib/family/family";
import { sayNext } from "../../lib/say-next";
import { useGo } from "../../navigation/go";
import { Screen, Text, WhenLoaded } from "../../ui";
import { AskFirst } from "../me/parts";

import { AboutPerson, Block, BlockedByMe } from "./AboutPerson";
import { Gone, OnlyWithFamilies, styles, WordHere, type Word } from "./parts";

import type { ScreenProps } from "../../features/types";
import type { FamilyPerson } from "@familia/sdk";

type Params = { familyId: string; userId: string };

/** One person in a family, and all that the two of them have with each other. */
export const FamilyPersonScreen = ({ route: { params } }: ScreenProps<Params>) => (
  <OnlyWithFamilies>
    <One key={`${params.familyId}-${params.userId}`} {...params} />
  </OnlyWithFamilies>
);

const personIn = (all: OneFamily | null | undefined, id: string) =>
  all?.people.find(({ userId }) => userId === id);

function One({ familyId, userId }: Params) {
  const go = useGo();
  const { loaded, wasIn, whyMissing } = useFamily(familyId);
  const { data, refresh } = loaded;
  const [word, setWord] = useState<Word | null>(null);
  if (data && !data.all) {
    return <Gone why={t("en", wasIn() ? "family.one.notAnyMore" : "family.one.gone")} />;
  }
  const person = personIn(data?.all, userId);
  const isMember = person?.state === "member";
  const remove = (all: OneFamily, person: FamilyPerson) => {
    const { firstName: name } = person;
    const failed = t("en", "family.remove.failed");
    return (
      <AskFirst
        opener="quiet"
        open={t("en", "family.remove")}
        label={t("en", "family.removeFor", { name: fullName(person) })}
        title={t("en", "family.remove.title", { name })}
        text={t("en", "family.remove.does", { name })}
        yes={t("en", "family.remove")}
        no={t("en", "action.cancel")}
        why={whyOf(failed)}
        onYes={async () => {
          try {
            await api.removeFamilyMember(familyId, userId);
          } catch (err) {
            const problem = await whyMissing(
              err,
              orHasLeft(person, () => failed),
            );
            return setWord((last) => ({ problem, count: (last?.count ?? 0) + 1 }));
          }
          const done = all.link ? "family.remove.doneNewLink" : "family.remove.done";
          sayNext(t("en", done, { name }));
          return go.back();
        }}
      />
    );
  };
  return (
    <Screen
      title={person ? fullName(person) : undefined}
      // Without an age there is a block between the two, and the page has no word about it.
      intro={isMember && person.age !== null ? ageInWords(person.age) : undefined}
      refresh={refresh}
      parts
    >
      <WordHere word={word} />
      <WhenLoaded of={loaded}>
        {({ all }) => {
          if (!all) return null;
          if (!person) return <Text>{t("en", "phone.family.person.gone")}</Text>;
          const { firstName: name } = person;
          if (!isMember) return <Text>{t("en", "family.person.left", { name })}</Text>;
          return (
            <>
              {person.age === null ? (
                <BlockedByMe userId={userId} />
              ) : (
                <AboutPerson familyId={familyId} person={person} />
              )}
              {person.age === null && !all.family.isCreator ? null : (
                <View style={styles.near}>
                  {person.age === null ? null : <Block person={person} />}
                  {all.family.isCreator ? remove(all, person) : null}
                </View>
              )}
            </>
          );
        }}
      </WhenLoaded>
    </Screen>
  );
}
