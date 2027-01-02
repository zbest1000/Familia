import { t } from "@familia/copy";
import { RelationshipAnswer } from "@familia/domain";
import { isNotFound, mayHaveWorked } from "@familia/sdk";
import { useState } from "react";
import { View } from "react-native";

import { api } from "../../lib/api";
import { sayNext } from "../../lib/say-next";
import { useLoad } from "../../lib/use-load";
import { useGo } from "../../navigation/go";
import { Button, Foot, IntoView, OneChoice, Problem, Screen, Text, WhenLoaded } from "../../ui";

import { OnlyWithFamilies, styles } from "./parts";
import { inWords, savedAs, whyNotOf } from "./related";

import type { ScreenProps } from "../../features/types";
import type { Choice } from "../../ui";
import type { FamilyAnswers, FamilyPerson } from "@familia/sdk";

type Params = { familyId: string; userId: string };

/** What someone is to this person. All of it is optional, and can be taken back. */
export const FamilyRelatedScreen = ({ route: { params } }: ScreenProps<Params>) => (
  <OnlyWithFamilies>
    <Load key={`${params.familyId}-${params.userId}`} {...params} />
  </OnlyWithFamilies>
);

/** Nothing if they aren't in the family, or there is a block between the two. */
async function load({ familyId, userId }: Params) {
  try {
    const person = (await api.familyPeople(familyId)).find((one) => one.userId === userId);
    if (person?.state !== "member" || person.age === null) return { now: null };
    return { now: { person, answers: await api.familyAnswers(userId) } };
  } catch (err) {
    if (isNotFound(err)) return { now: null };
    throw err;
  }
}

function Load(params: Params) {
  const loaded = useLoad(() => load(params), t("en", "family.loadFailed"));
  // What was there when the page opened: what they choose isn't changed under their hands.
  const now = loaded.data?.now;
  if (now) return <Form person={now.person} answers={now.answers} />;
  return (
    <Screen>
      <WhenLoaded of={loaded}>
        {() => <Text>{t("en", "phone.family.person.nothing")}</Text>}
      </WhenLoaded>
    </Screen>
  );
}

const NO_ANSWER = "";
type Chosen = RelationshipAnswer | typeof NO_ANSWER;
const ANSWERS: Choice<Chosen>[] = [
  ...RelationshipAnswer.options.map((value) => ({ value, label: inWords(value) })),
  { value: NO_ANSWER, label: t("en", "family.related.none") },
];

function Form({
  person: { userId, firstName: name },
  answers: { mine },
}: {
  person: FamilyPerson;
  answers: FamilyAnswers;
}) {
  const go = useGo();
  // Not among the drafts of the app: this can reveal an adoption, and is quickly chosen again.
  const [type, setType] = useState<Chosen | undefined>(mine.type ?? undefined);
  // Once there is an answer, the others make room: what comes next stands right below it.
  const [isChoosing, setChoosing] = useState(type === undefined);
  const [blood, setBlood] = useState(mine.biologicalLink ?? undefined);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ text: string; isUnsure: boolean; count: number }>();

  async function onSave() {
    setBusy(true);
    setProblem(undefined);
    const answer = type || null;
    try {
      await api.setRelationship(userId, {
        type: answer,
        biologicalLink: answer ? (blood ?? null) : null,
      });
      sayNext(savedAs(name, answer));
      go.back();
    } catch (err) {
      setProblem((last) => ({
        text: whyNotOf(err, name),
        isUnsure: mayHaveWorked(err),
        count: (last?.count ?? 0) + 1,
      }));
    }
    setBusy(false);
  }

  return (
    <Screen
      parts
      foot={
        <Foot>
          <Button
            label={t("en", "action.save")}
            busy={busy}
            busyLabel={t("en", "form.saving")}
            onPress={() => void onSave()}
          />
        </Foot>
      }
    >
      <View style={styles.part}>
        <OneChoice
          label={t("en", "family.related", { name })}
          hint={t("en", "family.related.whoSees", { name })}
          choices={ANSWERS.filter(({ value }) => isChoosing || value === type)}
          value={type}
          onChange={(next) => {
            setType(next);
            setChoosing(next === undefined);
          }}
          disabled={busy}
        />
        {isChoosing ? null : (
          <Button
            look="quiet"
            label={t("en", "familyTree.change")}
            accessibilityLabel={t("en", "familyTree.changeFor", { name })}
            disabled={busy}
            onPress={() => setChoosing(true)}
          />
        )}
      </View>
      {type ? (
        <OneChoice
          label={t("en", "family.blood")}
          hint={t("en", "family.blood.hint")}
          choices={[
            { value: true, label: t("en", "family.blood.yes") },
            { value: false, label: t("en", "family.blood.no") },
          ]}
          value={blood}
          onChange={setBlood}
          disabled={busy}
        />
      ) : null}
      {problem ? (
        <IntoView key={problem.count}>
          <Problem text={problem.text} isUnsure={problem.isUnsure} />
        </IntoView>
      ) : null}
    </Screen>
  );
}
