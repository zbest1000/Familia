import { t } from "@familia/copy";
import { ageOn, answersClash, familyTree, todayHere } from "@familia/domain";
import { isNotFound, type TreePerson } from "@familia/sdk";
import { space } from "@familia/tokens";
import { Fragment, useState } from "react";
import { StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { ageInWords, fullName } from "../../lib/family/family";
import { useMe } from "../../lib/signed-in";
import { useLoad } from "../../lib/use-load";
import { useGo } from "../../navigation/go";
import {
  Button,
  Card,
  colors,
  corners,
  Heading,
  Note,
  Part,
  Press,
  Row,
  Rows,
  Screen,
  Text,
  useLargeText,
  WhenLoaded,
} from "../../ui";

import { Gone, OnlyWithFamilies, styles as shared, WordHere, type Word } from "./parts";
import { Confirm, inWords, theySaid } from "./related";

import type { ScreenProps } from "../../features/types";

type Params = { familyId: string };

/** One family as this person sees it: by what they said themselves, and by nothing else. */
export const FamilyTreeScreen = ({ route: { params } }: ScreenProps<Params>) => (
  <OnlyWithFamilies>
    <Tree key={params.familyId} familyId={params.familyId} />
  </OnlyWithFamilies>
);

async function loadTree(id: string) {
  try {
    const [families, people] = await Promise.all([api.listFamilies(), api.familyTree(id)]);
    const family = families.find((one) => one.id === id);
    return { shown: family ? { name: family.name, people } : null };
  } catch (err) {
    if (isNotFound(err)) return { shown: null };
    throw err;
  }
}

function Tree({ familyId }: Params) {
  const loaded = useLoad(() => loadTree(familyId), t("en", "familyTree.loadFailed"));
  const { data, refresh } = loaded;
  const [word, setWord] = useState<Word | null>(null);
  if (data && !data.shown) return <Gone why={t("en", "family.one.gone")} />;
  return (
    <Screen
      intro={data?.shown ? t("en", "familyTree.of", { name: data.shown.name }) : undefined}
      refresh={refresh}
      parts
    >
      <WordHere word={word} />
      <WhenLoaded of={loaded}>
        {({ shown }) =>
          shown && (
            <Inside
              familyId={familyId}
              people={shown.people}
              onDone={async (said) => {
                setWord((last) => ({ ...said, count: (last?.count ?? 0) + 1 }));
                await refresh();
              }}
            />
          )
        }
      </WhenLoaded>
    </Screen>
  );
}

type About = {
  familyId: string;
  people: TreePerson[];
  onDone: (said: Omit<Word, "count">) => Promise<void>;
};

function Inside({ familyId, people, onDone }: About) {
  const isLarge = useLargeText();
  const { generations, others, unplaced } = familyTree(people);
  return (
    <>
      <Part title={t("en", "familyTree.tree")}>
        {people.length === 0 ? <Text>{t("en", "family.people.none")}</Text> : null}
        <View style={isLarge && styles.list}>
          {generations.map(({ isMine, groups }, at) => (
            <Fragment key={groups[0]?.group ?? "mine"}>
              {/* Only between generations. Whose child someone is, nobody said, so no line says it. */}
              {at > 0 && !isLarge ? <View style={styles.line} /> : null}
              <View style={styles.generation}>
                {isMine ? <You /> : null}
                {groups.map(({ group, people: some }) => (
                  <View key={group} style={shared.part}>
                    <Heading level={3}>{t("en", `familyTree.group.${group}`)}</Heading>
                    <People {...{ familyId, onDone }} people={some} />
                  </View>
                ))}
              </View>
            </Fragment>
          ))}
        </View>
      </Part>
      {others.length > 0 ? (
        <Part title={t("en", "familyTree.others")}>
          <People {...{ familyId, onDone }} people={others} />
        </Part>
      ) : null}
      {unplaced.length > 0 ? (
        <Part title={t("en", "familyTree.unplaced")}>
          <Text emphasis="secondary">{t("en", "familyTree.unplaced.about")}</Text>
          {unplaced.map((person) => (
            <Unplaced key={person.userId} {...{ familyId, person, onDone }} />
          ))}
        </Part>
      ) : null}
      <View style={shared.near}>
        <Text emphasis="secondary">{t("en", "familyTree.intro")}</Text>
        <Text emphasis="secondary">{t("en", "familyTree.whoSees")}</Text>
      </View>
    </>
  );
}

function You() {
  const me = useMe();
  const age = ageOn(me.dateOfBirth.slice(0, 10), todayHere());
  return (
    <View accessible style={[styles.card, styles.you]}>
      <Text variant="label">{t("en", "familyTree.you")}</Text>
      <Text strong>{fullName(me)}</Text>
      <Text variant="bodySmall" emphasis="secondary">
        {ageInWords(age)}
      </Text>
    </View>
  );
}

/** Small cards, two beside each other, or rows with large text. Each opens the page of the person. */
function People({ familyId, people }: About) {
  const go = useGo();
  const isLarge = useLargeText();
  const shown = people.map((person) => {
    const { userId, mine, age } = person;
    return {
      userId,
      name: fullName(person),
      about: [ageInWords(age), ...(mine ? [inWords(mine)] : [])],
      onPress: () => go.to("FamilyPerson", { familyId, userId }),
    };
  });
  return (
    <>
      {isLarge ? (
        <Rows>
          {shown.map(({ userId, name, about, onPress }) => (
            <Row key={userId} title={name} note={about} onPress={onPress} />
          ))}
        </Rows>
      ) : (
        <View style={styles.cards}>
          {shown.map(({ userId, name, about, onPress }) => (
            <Press
              key={userId}
              accessibilityRole="button"
              accessibilityLabel={[name, ...about].join(", ")}
              onPress={onPress}
              android_ripple={{ color: colors.hairline }}
              style={({ pressed }) => [styles.card, styles.person, pressed && styles.pressed]}
            >
              <Text strong>{name}</Text>
              {about.map((line) => (
                <Text key={line} variant="bodySmall" emphasis="secondary">
                  {line}
                </Text>
              ))}
            </Press>
          ))}
        </View>
      )}
      {people.map((person) => (
        <Clash key={person.userId} familyId={familyId} person={person} />
      ))}
    </>
  );
}

/** What the two said can't both be right. Only this person sees that, here. */
function Clash({
  familyId,
  person: { userId, firstName: name, mine, theirs, suggested },
}: {
  familyId: string;
  person: TreePerson;
}) {
  const go = useGo();
  if (!theirs || !answersClash(mine, suggested)) return null;
  return (
    <Note>
      <Text>{theySaid(name, theirs)}</Text>
      <Text>{t("en", "familyTree.clash")}</Text>
      <Button
        look="second"
        compact
        label={t("en", "familyTree.change")}
        accessibilityLabel={t("en", "familyTree.changeFor", { name })}
        onPress={() => go.to("FamilyRelated", { familyId, userId })}
      />
    </Note>
  );
}

/** Nobody said yet what they are to this person, or only that they aren't sure. */
function Unplaced({
  familyId,
  person,
  onDone,
}: Pick<About, "familyId" | "onDone"> & { person: TreePerson }) {
  const go = useGo();
  const { userId, firstName: name, age, mine, theirs, suggested } = person;
  const isUnanswered = mine === null;
  const change = () => go.to("FamilyRelated", { familyId, userId });
  return (
    <Card style={shared.part}>
      <View>
        <Text strong>{fullName(person)}</Text>
        <Text variant="bodySmall" emphasis="secondary">
          {ageInWords(age)}
        </Text>
        {isUnanswered ? null : (
          <Text variant="bodySmall" emphasis="secondary">
            {inWords(mine)}
          </Text>
        )}
      </View>
      {theirs && suggested && isUnanswered ? (
        <>
          <Text>{theySaid(name, theirs)}</Text>
          <Confirm {...{ userId, name, suggested, onDone }} />
        </>
      ) : null}
      {isUnanswered ? (
        <Button look="second" label={t("en", "family.related", { name })} onPress={change} />
      ) : (
        <Button
          look="second"
          label={t("en", "familyTree.change")}
          accessibilityLabel={t("en", "familyTree.changeFor", { name })}
          onPress={change}
        />
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  generation: { gap: space.s5 },
  list: { gap: space.s6 },
  line: {
    width: 1,
    height: space.s6,
    marginVertical: space.s3,
    alignSelf: "center",
    backgroundColor: colors.edge,
  },
  cards: { flexDirection: "row", flexWrap: "wrap", gap: space.s3 },
  card: {
    gap: 2,
    padding: space.s3,
    borderWidth: 1,
    borderColor: colors.hairline,
    borderRadius: corners.card,
    backgroundColor: colors.page,
  },
  // Two have room beside each other, and one alone doesn't get as wide as the page.
  person: { flexBasis: "46%", flexGrow: 1, maxWidth: "100%", minHeight: 64 },
  pressed: { backgroundColor: colors.soft },
  you: { borderWidth: 2, padding: space.s3 - 1, borderColor: colors.text },
});
