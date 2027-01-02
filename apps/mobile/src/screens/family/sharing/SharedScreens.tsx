// What others share with this person, and what someone sees of theirs.

import { t } from "@familia/copy";
import { sharedWith } from "@familia/domain";
import { inOneList, kindInWords } from "@familia/records";

import { api } from "../../../lib/api";
import { fullName } from "../../../lib/family/family";
import { loadChoices, loadReachable } from "../../../lib/family/sharing";
import { useLoad } from "../../../lib/use-load";
import { useGo } from "../../../navigation/go";
import { Empty, Row, Rows, Screen, Text, WhenLoaded } from "../../../ui";
import { OnlyWithFamilies } from "../parts";

import { SharedKinds } from "./SharedKinds";
import { kindsOf } from "./words";

import type { ScreenProps } from "../../../features/types";

type Params = { userId: string };

const NothingToShow = () => <Text>{t("en", "phone.family.person.nothing")}</Text>;

export const FamilySharedScreen = () => (
  <OnlyWithFamilies>
    <Everyone />
  </OnlyWithFamilies>
);

/** Who shares something with them, and only which kinds. That alone is no look at any record. */
function Everyone() {
  const go = useGo();
  const loaded = useLoad(() => api.sharedWithMe(), t("en", "shared.loadFailed"));
  return (
    <Screen intro={t("en", "shared.intro")} refresh={loaded.refresh}>
      <WhenLoaded of={loaded}>
        {(people) =>
          people.length === 0 ? (
            <Empty text={t("en", "shared.none")} />
          ) : (
            <Rows>
              {people.map((person) => (
                <Row
                  key={person.userId}
                  person={fullName(person)}
                  title={fullName(person)}
                  note={[inOneList(person.kinds.map(kindInWords))]}
                  onPress={() => go.to("SharedFrom", { userId: person.userId })}
                />
              ))}
            </Rows>
          )
        }
      </WhenLoaded>
    </Screen>
  );
}

export const SharedFromScreen = ({ route: { params } }: ScreenProps<Params>) => (
  <OnlyWithFamilies>
    <From key={params.userId} userId={params.userId} />
  </OnlyWithFamilies>
);

async function loadFrom(userId: string) {
  const [shared, { people }] = await Promise.all([api.sharedWithMe(), loadReachable()]);
  const by = shared.find((one) => one.userId === userId);
  const person = by ?? people.find((one) => one.userId === userId);
  return { person, kinds: by?.kinds ?? [] };
}

function From({ userId }: Params) {
  const loaded = useLoad(() => loadFrom(userId), t("en", "shared.loadFailed"));
  const name = loaded.data?.person?.firstName;
  return (
    <Screen
      title={name === undefined ? undefined : t("en", "shared.from", { name })}
      refresh={loaded.refresh}
    >
      <WhenLoaded of={loaded}>
        {({ kinds }) => {
          if (name === undefined) return <NothingToShow />;
          if (kinds.length === 0) return <Text>{t("en", "shared.from.nothing", { name })}</Text>;
          return (
            <>
              <Text>{t("en", "shared.from.about", { name })}</Text>
              <Text>{t("en", "shared.from.keep", { name })}</Text>
              <SharedKinds
                kinds={kinds}
                load={(kind) => api.readShared(userId, kind)}
                gone={t("en", "shared.gone", { name })}
                canCall
              />
            </>
          );
        }}
      </WhenLoaded>
    </Screen>
  );
}

export const SharePreviewScreen = ({ route: { params } }: ScreenProps<Params>) => (
  <OnlyWithFamilies>
    <Preview key={params.userId} userId={params.userId} />
  </OnlyWithFamilies>
);

/** The same page as that person has, filled with what they would see. */
function Preview({ userId }: Params) {
  const loaded = useLoad(loadChoices, t("en", "sharing.loadFailed"));
  const person = loaded.data?.people.find((one) => one.userId === userId);
  const name = person?.firstName ?? "";
  return (
    <Screen
      title={person && t("en", "phone.family.seenBy", { name })}
      intro={person && t("en", "phone.family.seenBy.about")}
      refresh={loaded.refresh}
    >
      <WhenLoaded of={loaded}>
        {({ choices }) => {
          if (!person) return <NothingToShow />;
          const kinds = kindsOf(sharedWith(userId, choices));
          if (kinds.length === 0) return <Text>{t("en", "sharing.person.nothing", { name })}</Text>;
          return (
            <SharedKinds
              // What is open may not be shared any more.
              key={JSON.stringify(sharedWith(userId, choices))}
              kinds={kinds}
              load={(kind) => api.previewShared(userId, kind)}
              gone={t("en", "shared.gonePreview", { name })}
            />
          );
        }}
      </WhenLoaded>
    </Screen>
  );
}
