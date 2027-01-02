// What one family, or one person, gets: how it is now, and the form that changes it.

import { t } from "@familia/copy";
import {
  isSameChoice,
  notesIn,
  notIncluded,
  sharedWith,
  type PersonSharing,
} from "@familia/domain";
import { isNotFound, mayHaveWorked, type FamilyPerson } from "@familia/sdk";
import { useState } from "react";
import { View } from "react-native";

import { api } from "../../../lib/api";
import { fullName } from "../../../lib/family/family";
import { loadChoices, type SharingNow, type WithMembers } from "../../../lib/family/sharing";
import { useAnew } from "../../../lib/use-anew";
import { whyFailed } from "../../../lib/why-failed";
import { useGo } from "../../../navigation/go";
import { Button, Problem, Screen, Text, WhenLoaded } from "../../../ui";
import { AskFirst } from "../../me/parts";
import { Gone, OnlyWithFamilies, styles, WordHere, type Word } from "../parts";

import { KindsForm } from "./KindsForm";
import { familyGets, kindsOf, namesOf, personGets, type FamilyChoice } from "./words";

import type { ScreenProps } from "../../../features/types";

const FAILED = () => t("en", "sharing.form.failed");

/** How it is now, what was done, and the form while it is open: it begins with what was there then. */
function useSharing() {
  const loaded = useAnew(loadChoices, t("en", "sharing.loadFailed"));
  const { anew } = loaded;
  const [word, setWord] = useState<Word | null>(null);
  const [form, setForm] = useState<SharingNow | null>(null);
  const say = (said: Omit<Word, "count"> | null) =>
    setWord((last) => said && { ...said, count: (last?.count ?? 0) + 1 });
  /** What was done, or why not, and then how it is now. */
  function onDone(said: Omit<Word, "count">) {
    setForm(null);
    say(said);
    void anew();
  }
  const unsure = () => onDone({ problem: t("en", "sharing.unsure"), isUnsure: true });
  return {
    loaded,
    form,
    onDone,
    /** An answer was lost, and no form says so. */
    unsure,
    open: (now: SharingNow) => {
      say(null);
      setForm(now);
    },
    /** For `onUnsure` and `onCancel` of the form. */
    ofForm: {
      onUnsure: () => void anew(),
      onCancel: (isLost: boolean) => (isLost ? unsure() : setForm(null)),
    },
    wordHere: (
      <WordHere
        word={word}
        onLook={() => {
          say(null);
          void anew();
        }}
      />
    ),
    hasWord: word !== null,
  };
}

/**
 * Looks how it is now before the form is there, so that it can't begin with something old: saving
 * that would share again what they took back elsewhere.
 */
function Choose({ label, onOpen }: { label: string; onOpen: (now: SharingNow) => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function onPress() {
    setBusy(true);
    setProblem(null);
    try {
      onOpen(await loadChoices());
    } catch (err) {
      setProblem(whyFailed(err, t("en", "sharing.loadFailed")));
    }
    setBusy(false);
  }
  return (
    <>
      <Button label={label} busy={busy} onPress={() => void onPress()} />
      <Problem text={problem} isOffline />
    </>
  );
}

export const ShareWithFamilyScreen = ({ route: { params } }: ScreenProps<{ familyId: string }>) => (
  <OnlyWithFamilies>
    <WithFamily key={params.familyId} familyId={params.familyId} />
  </OnlyWithFamilies>
);

const familyIn = (now: SharingNow | null, familyId: string) => ({
  family: now?.families.find(({ id }) => id === familyId),
  choice: now?.choices.families.find((one) => one.familyId === familyId),
});

/** It names whom it is for, so that someone who joins at this moment is not among them. */
const shareWith = (
  familyId: string,
  members: FamilyPerson[],
  { kinds, notes }: Omit<PersonSharing, "items">,
) => api.shareWithFamily({ familyId, kinds, notes, people: members.map(({ userId }) => userId) });

function WithFamily({ familyId }: { familyId: string }) {
  const sharing = useSharing();
  const { loaded, form, onDone } = sharing;
  const asked = familyIn(form, familyId);
  const { family, choice } = familyIn(loaded.data, familyId);
  if (form && asked.family) {
    const { name, members } = asked.family;
    return (
      <KindsForm
        title={t("en", "sharing.family.formFor", { name })}
        about={t("en", "sharing.family.who", { names: namesOf(members) })}
        who={t("en", "sharing.family.included", { names: namesOf(members) })}
        saved={asked.choice ? { ...asked.choice, items: [] } : null}
        onSave={async (chosen) => {
          try {
            await shareWith(familyId, members, chosen);
          } catch (err) {
            if (!isNotFound(err)) throw err;
            return onDone({ problem: FAILED() });
          }
          return onDone({ done: t("en", "sharing.saved") });
        }}
        {...sharing.ofForm}
      />
    );
  }
  if ((loaded.data && !family) || form) return <Gone why={t("en", "family.one.gone")} />;
  return (
    <Screen title={family?.name} refresh={loaded.refresh}>
      {sharing.wordHere}
      <WhenLoaded of={loaded}>
        {() => family && <FamilyNow {...{ family, choice, sharing }} />}
      </WhenLoaded>
    </Screen>
  );
}

function FamilyNow({
  family: { id, members },
  choice,
  sharing: { onDone, unsure, open },
}: {
  family: WithMembers;
  choice: FamilyChoice | undefined;
  sharing: ReturnType<typeof useSharing>;
}) {
  const [busy, setBusy] = useState(false);
  const isShared = choice !== undefined && choice.kinds.length > 0;
  const missing = notIncluded(members, choice);
  const included = members.filter((one) => !missing.includes(one));

  async function include() {
    if (!choice) return;
    setBusy(true);
    try {
      // They may have taken something back elsewhere. To send what is on the screen would share it again.
      const { choice: now } = familyIn(await loadChoices(), id);
      if (!isSameChoice(choice, now)) {
        return onDone({ problem: t("en", "sharing.family.changedMeanwhile") });
      }
    } catch (err) {
      setBusy(false);
      return onDone({ problem: whyFailed(err, FAILED()) });
    }
    try {
      await shareWith(id, members, choice);
      onDone({ done: t("en", "sharing.family.included.done", { names: namesOf(missing) }) });
    } catch (err) {
      if (mayHaveWorked(err)) unsure();
      else onDone({ problem: whyFailed(err, FAILED()) });
    }
    return setBusy(false);
  }

  return (
    <>
      <Text>{familyGets(choice)}</Text>
      {isShared && members.length > 0 ? (
        <>
          <Text>
            {included.length > 0
              ? t("en", "sharing.family.included", { names: namesOf(included) })
              : t("en", "sharing.family.nobody")}
          </Text>
          <Text emphasis="secondary">{t("en", "sharing.family.exceptions")}</Text>
        </>
      ) : null}
      {members.length > 0 ? (
        <Choose
          label={t("en", isShared ? "phone.family.family.change" : "phone.family.family.choose")}
          onOpen={open}
        />
      ) : (
        <Text emphasis="secondary">{t("en", "sharing.family.nobodyYet")}</Text>
      )}
      {isShared && missing.length > 0 ? (
        <View style={styles.part}>
          <Text>{t("en", "sharing.family.new", { names: namesOf(missing) })}</Text>
          <Button
            look="second"
            label={t("en", "sharing.family.include", { names: namesOf(missing) })}
            busy={busy}
            onPress={() => void include()}
          />
        </View>
      ) : null}
    </>
  );
}

export const ShareWithPersonScreen = ({ route: { params } }: ScreenProps<{ userId: string }>) => (
  <OnlyWithFamilies>
    <WithPerson key={params.userId} userId={params.userId} />
  </OnlyWithFamilies>
);

const personIn = (now: SharingNow | null, userId: string) =>
  now?.people.find((one) => one.userId === userId);

/** What the form begins with. */
function savedFor(userId: string, { choices }: SharingNow): PersonSharing {
  const own = choices.people.find((one) => one.userId === userId);
  // Without whom it is for: the API refuses a setting with anything else in it.
  if (own) return { kinds: own.kinds, notes: own.notes, items: own.items };
  // From the family's, so that nothing is lost by a small change for one person. Notes only if
  // they go with all of it now: such a change never shares more.
  const now = sharedWith(userId, choices);
  return { kinds: now.kinds, notes: notesIn(now) === "all", items: [] };
}

function WithPerson({ userId }: { userId: string }) {
  const sharing = useSharing();
  const { loaded, form, onDone } = sharing;
  const asked = personIn(form, userId);
  const person = personIn(loaded.data, userId);

  /** Fails as the API does, except if the two are in no family together any more. */
  async function save(name: string, setting: PersonSharing | null) {
    try {
      await api.shareWithPerson(userId, setting);
    } catch (err) {
      if (!isNotFound(err)) throw err;
      return onDone({ problem: t("en", "sharing.person.gone", { name }) });
    }
    return onDone({ done: t("en", "sharing.saved") });
  }

  if (form && asked) {
    const { firstName: name } = asked;
    const about = [
      t("en", "sharing.people.about"),
      notesIn(sharedWith(userId, form.choices)) === "some" &&
        t("en", "sharing.person.someNotes", { name }),
    ];
    return (
      <KindsForm
        title={t("en", "sharing.person.changeFor", { name })}
        about={about.filter(Boolean).join(" ")}
        who={t("en", "sharing.family.included", { names: fullName(asked) })}
        saved={savedFor(userId, form)}
        sensitiveFor={name}
        onSave={(chosen) => save(name, chosen)}
        {...sharing.ofForm}
      />
    );
  }
  return (
    <Screen
      title={person && t("en", "phone.family.shareWith", { name: person.firstName })}
      refresh={loaded.refresh}
    >
      {sharing.wordHere}
      <WhenLoaded of={loaded}>
        {(now) =>
          person ? (
            <PersonNow {...{ person, now, sharing, save }} />
          ) : sharing.hasWord ? null : (
            <Text>{t("en", "phone.family.person.nothing")}</Text>
          )
        }
      </WhenLoaded>
    </Screen>
  );
}

function PersonNow({
  person,
  now: { choices },
  sharing: { unsure, open },
  save,
}: {
  person: FamilyPerson;
  now: SharingNow;
  sharing: ReturnType<typeof useSharing>;
  save: (name: string, setting: PersonSharing | null) => Promise<void>;
}) {
  const go = useGo();
  const { userId, firstName: name } = person;
  const gets = sharedWith(userId, choices);
  return (
    <>
      <Text>{personGets(person, choices)}</Text>
      {gets.from === "nothing" ? null : (
        <Text emphasis="secondary">
          {t("en", gets.from === "person" ? "sharing.person.own" : "sharing.person.family", {
            name,
          })}
        </Text>
      )}
      <Choose
        label={t(
          "en",
          kindsOf(gets).length > 0 ? "phone.family.person.change" : "phone.family.person.choose",
          {
            name,
          },
        )}
        onOpen={open}
      />
      {kindsOf(gets).length > 0 ? (
        <Button
          look="second"
          label={t("en", "sharing.person.preview", { name })}
          onPress={() => go.to("SharePreview", { userId })}
        />
      ) : null}
      {gets.from === "person" ? (
        <AskFirst
          opener="quiet"
          open={t("en", "sharing.person.asFamily")}
          label={`${t("en", "sharing.person.asFamily")}: ${name}`}
          title={t("en", "sharing.person.asFamily.title", { name })}
          text={t("en", "sharing.person.asFamily.does", { name })}
          yes={t("en", "sharing.person.asFamily.yes")}
          no={t("en", "action.cancel")}
          look="main"
          why={(err) => whyFailed(err, FAILED())}
          onYes={async () => {
            try {
              await save(name, null);
            } catch (err) {
              if (!mayHaveWorked(err)) throw err;
              unsure();
            }
          }}
        />
      ) : null}
    </>
  );
}
