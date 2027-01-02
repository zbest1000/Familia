import { t } from "@familia/copy";
import { kindInWords } from "@familia/records";
import { mayHaveWorked } from "@familia/sdk";
import { useState } from "react";
import { View } from "react-native";

import { api } from "../../../lib/api";
import { fullName } from "../../../lib/family/family";
import { loadChoices, type SharingNow } from "../../../lib/family/sharing";
import { useDates } from "../../../lib/me/dates";
import { useAnew } from "../../../lib/use-anew";
import { whyFailed } from "../../../lib/why-failed";
import { useGo } from "../../../navigation/go";
import { Button, Empty, Part, Row, Rows, Screen, Text, WhenLoaded } from "../../../ui";
import { AskFirst } from "../../me/parts";
import { OnlyWithFamilies, styles, WordHere, type Word } from "../parts";

import { familyGets, personGets } from "./words";

import type { SharingView } from "@familia/domain";

export const FamilySharingScreen = () => (
  <OnlyWithFamilies>
    <Sharing />
  </OnlyWithFamilies>
);

async function loadAll() {
  const [now, views] = await Promise.all([loadChoices(), api.sharingViews()]);
  return { ...now, views };
}

/** All that they share, with whom, and who looked. Each row opens the page where they choose. */
function Sharing() {
  const loaded = useAnew(loadAll, t("en", "sharing.loadFailed"));
  const { anew, refresh } = loaded;
  const [word, setWord] = useState<Word | null>(null);
  const say = (said: Omit<Word, "count">) =>
    setWord((last) => ({ ...said, count: (last?.count ?? 0) + 1 }));

  async function stop() {
    try {
      await api.stopSharing();
      say({ done: t("en", "sharing.stop.done") });
    } catch (err) {
      if (!mayHaveWorked(err)) throw err;
      // The page says it, and not the question, which is over if it worked.
      say({ problem: t("en", "sharing.stop.unsure"), isUnsure: true });
    }
    void anew();
  }

  return (
    <Screen intro={t("en", "sharing.intro")} refresh={refresh} parts>
      <WordHere
        word={word}
        onLook={() => {
          setWord(null);
          void anew();
        }}
      />
      <WhenLoaded of={loaded}>
        {(all) => (
          <>
            <Whom now={all} />
            <WhoLooked views={all.views} />
            <View style={styles.part}>
              <Text>{t("en", "sharing.never")}</Text>
              <Text>{t("en", "sharing.takeBack")}</Text>
              {all.choices.families.length + all.choices.people.length > 0 ? (
                <AskFirst
                  open={t("en", "sharing.stop")}
                  title={t("en", "sharing.stop.title")}
                  text={t("en", "sharing.stop.does")}
                  yes={t("en", "sharing.stop.yes")}
                  no={t("en", "action.cancel")}
                  why={(err) => whyFailed(err, t("en", "sharing.stop.failed"))}
                  onYes={stop}
                />
              ) : null}
            </View>
          </>
        )}
      </WhenLoaded>
    </Screen>
  );
}

function Whom({ now: { families, people, choices } }: { now: SharingNow }) {
  const go = useGo();
  if (families.length === 0) {
    return (
      <Empty text={t("en", "sharing.noFamily")}>
        <Button label={t("en", "sharing.toFamily")} onPress={() => go.to("Family")} />
      </Empty>
    );
  }
  return (
    <>
      <Part title={t("en", "sharing.families")}>
        <Rows>
          {families.map(({ id, name }) => (
            <Row
              key={id}
              kind="family"
              title={name}
              note={[familyGets(choices.families.find(({ familyId }) => familyId === id))]}
              onPress={() => go.to("ShareWithFamily", { familyId: id })}
            />
          ))}
        </Rows>
      </Part>
      <Part title={t("en", "sharing.people")}>
        <Text emphasis="secondary">
          {t("en", people.length > 0 ? "sharing.people.about" : "sharing.people.none")}
        </Text>
        {people.length > 0 ? (
          <Rows>
            {people.map((person) => (
              <Row
                key={person.userId}
                person={fullName(person)}
                title={fullName(person)}
                note={[personGets(person, choices)]}
                onPress={() => go.to("ShareWithPerson", { userId: person.userId })}
              />
            ))}
          </Rows>
        ) : null}
      </Part>
    </>
  );
}

const AT_FIRST = 10;
/** The API gives no more than these. */
const MOST = 100;

function WhoLooked({ views }: { views: SharingView[] }) {
  const { moment } = useDates();
  const [showsAll, setShowsAll] = useState(false);
  const shown = showsAll ? views : views.slice(0, AT_FIRST);
  return (
    <Part title={t("en", "sharing.views")}>
      {views.length === 0 ? (
        <Text emphasis="secondary">{t("en", "sharing.views.none")}</Text>
      ) : (
        <Rows>
          {shown.map(({ firstName, lastName, kind, viewedAt }, at) => (
            <Row
              // Two can have looked at the same thing in the same moment.
              key={`${viewedAt} ${at}`}
              title={t("en", "sharing.views.one", {
                name: firstName
                  ? fullName({ firstName, lastName })
                  : t("en", "sharing.views.nobody"),
                kind: kindInWords(kind),
              })}
              note={moment(viewedAt)}
            />
          ))}
        </Rows>
      )}
      {views.length > shown.length ? (
        <Button
          look="quiet"
          label={t("en", "sharing.views.more")}
          onPress={() => setShowsAll(true)}
        />
      ) : views.length >= MOST ? (
        <Text variant="bodySmall" emphasis="secondary">
          {t("en", "sharing.views.most", { count: views.length })}
        </Text>
      ) : null}
    </Part>
  );
}
