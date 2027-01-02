import { t, WAS_MEMBER_NOTE } from "@familia/copy";
import { familyProblem, mayHaveWorked } from "@familia/sdk";
import { useCallback, useEffect, useState } from "react";
import { AccessibilityInfo, View } from "react-native";

import { api } from "../../lib/api";
import { linkOf, whyNoFamily } from "../../lib/family/family";
import { readLink } from "../../lib/our-link";
import { useHere } from "../../lib/use-here";
import { useLoad } from "../../lib/use-load";
import { useGo } from "../../navigation/go";
import { Button, Note, Problem, Saved, Screen, Text, WhenLoaded } from "../../ui";
import { ScanOrPaste } from "../../ui/ScanOrPaste";

import { ACCEPT, Agree, OnlyWithFamilies, styles } from "./parts";

type Family = Awaited<ReturnType<typeof api.previewFamily>>;

/**
 * Where they are. The secret of the link is only here: never in the route, in a notice or in a log.
 * Leaving the page forgets it.
 */
type Step =
  /** `why`: the last link is of no use. */
  | { is: "looking"; why: string | null }
  | { is: "opened"; token: string }
  | { is: "asked"; creator: string }
  | { is: "member"; familyId: string };

/** From a link to having asked to join. */
export const FamilyJoinScreen = () => (
  <OnlyWithFamilies>
    <Join />
  </OnlyWithFamilies>
);

function Join() {
  const [step, setStep] = useState<Step>({ is: "looking", why: null });
  const drop = useCallback((why: string) => {
    setStep({ is: "looking", why });
    AccessibilityInfo.announceForAccessibility(why);
  }, []);
  if (step.is === "opened") {
    return <Opened key={step.token} token={step.token} onNotWorking={drop} onStep={setStep} />;
  }
  if (step.is === "asked") return <AskedToJoin creator={step.creator} />;
  if (step.is === "member") return <IsMember familyId={step.familyId} />;
  return (
    <Screen key="looking" intro={t("en", "join.how")} parts>
      {step.why ? <Problem text={step.why} /> : null}
      <ScanOrPaste path="/join" onToken={(token) => setStep({ is: "opened", token })} />
    </Screen>
  );
}

const openFamily = (go: ReturnType<typeof useGo>, id: string) => {
  // Back leads from there to their families.
  go.to("Family");
  go.to("FamilyOne", { id });
};

function AskedToJoin({ creator }: { creator: string }) {
  const go = useGo();
  return (
    <Screen key="asked" head="none">
      <Saved text={t("en", "join.waiting", { name: creator })}>
        <Text>{t("en", "join.waiting.next")}</Text>
        <Button label={t("en", "family.one.back")} onPress={() => go.to("Family")} />
      </Saved>
    </Screen>
  );
}

function IsMember({ familyId }: { familyId: string }) {
  const go = useGo();
  return (
    <Screen key="member" head="none">
      <Saved text={t("en", "join.member")}>
        <Button label={t("en", "join.openFamily")} onPress={() => openFamily(go, familyId)} />
      </Saved>
    </Screen>
  );
}

type Mine = { id: string; isThisOne: boolean };

/**
 * Which of their own families a link may be for. Only whoever manages one can tell for sure, because
 * the API gives nobody else its link. The others are asked. Null if there is none, or no answer: then
 * they hear it once they ask to join. As on the website.
 */
async function sameOfMine(family: Family, token: string): Promise<Mine | null> {
  try {
    const same = (await api.listFamilies()).filter(
      (one) => one.name === family.name && one.creatorFirstName === family.creatorFirstName,
    );
    const managed = same.filter((one) => one.isCreator);
    const links = await Promise.all(managed.map(({ id }) => linkOf(id).catch(() => null)));
    const at = links.findIndex((link) => {
      const found = link && readLink(link.url, "/join");
      return found && "token" in found && found.token === token;
    });
    const thisOne = managed[at];
    if (thisOne) return { id: thisOne.id, isThisOne: true };
    const other = same.find((one) => !one.isCreator);
    return other ? { id: other.id, isThisOne: false } : null;
  } catch {
    return null;
  }
}

type Found =
  | { is: "there"; family: Family; mine: Mine | null }
  /** The link opens nothing, or not any more. */
  | { is: "gone" };

/** What a link opens, and what they can do with it. */
function Opened({
  token,
  onNotWorking,
  onStep,
}: {
  token: string;
  onNotWorking: (why: string) => void;
  onStep: (step: Step) => void;
}) {
  const loaded = useLoad<Found>(
    async () => {
      try {
        const family = await api.previewFamily(token);
        return { is: "there", family, mine: await sameOfMine(family, token) };
      } catch (err) {
        if (await familyProblem(err)) return { is: "gone" };
        throw err;
      }
    },
    t("en", "join.loadFailed"),
  );
  const { data } = loaded;
  const isGone = data?.is === "gone";
  const mineId = data?.is === "there" && data.mine?.isThisOne ? data.mine.id : null;
  useEffect(() => {
    if (isGone) onNotWorking(t("en", "join.notWorking"));
    else if (mineId) onStep({ is: "member", familyId: mineId });
  }, [isGone, mineId, onNotWorking, onStep]);
  if (data?.is === "there" && !mineId) {
    return <Ask {...{ token, family: data.family, mine: data.mine, onNotWorking, onStep }} />;
  }
  return (
    <Screen key="loading">
      <WhenLoaded of={loaded}>{() => null}</WhenLoaded>
    </Screen>
  );
}

function Ask({
  token,
  family,
  mine,
  onNotWorking,
  onStep,
}: {
  token: string;
  family: Family;
  /** One of theirs that looks the same. */
  mine: Mine | null;
  onNotWorking: (why: string) => void;
  onStep: (step: Step) => void;
}) {
  const go = useGo();
  const isHere = useHere();
  const { name, creatorFirstName: creator, members } = family;
  const [agrees, setAgrees] = useState(false);
  const [isMissing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ text: string; isUnsure: boolean } | null>(null);

  async function onAsk() {
    setProblem(null);
    if (!agrees) {
      setMissing(true);
      AccessibilityInfo.announceForAccessibility(t("en", "family.agree.missing"));
      return;
    }
    setBusy(true);
    try {
      const answer = await api.askToJoin(token, ACCEPT);
      if (!isHere()) return;
      onStep(
        answer.state === "member"
          ? { is: "member", familyId: answer.familyId }
          : { is: "asked", creator },
      );
    } catch (err) {
      const refused = await familyProblem(err);
      const text = await whyNoFamily(err, t("en", "join.failed"), t("en", "join.unsure"));
      if (!isHere()) return;
      // This link is of no more use to them.
      if (refused === "link_not_working" || refused === "request_declined") {
        return onNotWorking(text);
      }
      setProblem({ text, isUnsure: mayHaveWorked(err) });
      AccessibilityInfo.announceForAccessibility(text);
      setBusy(false);
    }
  }

  return (
    <Screen
      key="opened"
      title={name}
      intro={`${t("en", "join.managedBy", { name: creator })} ${
        members === 1 ? t("en", "join.onePerson") : t("en", "join.people", { members })
      }`}
      parts
    >
      {mine ? (
        <Note>
          <Text>{t("en", "join.sameName", { name, creator })}</Text>
          <Button label={t("en", "join.openFamily")} onPress={() => openFamily(go, mine.id)} />
        </Note>
      ) : null}
      {/* Only a warning is ever said. No warning doesn't mean that nobody is there. */}
      {family.someoneYouBlocked ? (
        <Note>
          <Text strong>{t("en", "join.someoneYouBlocked")}</Text>
          <Text>{t("en", "join.someoneYouBlocked.still")}</Text>
        </Note>
      ) : family.wasMember ? (
        <Note>
          <Text>{WAS_MEMBER_NOTE}</Text>
        </Note>
      ) : null}
      <Agree
        whoSees={t("en", "join.whoSees", { name: creator })}
        isOn={agrees}
        onChange={(isOn) => {
          setAgrees(isOn);
          setMissing(false);
        }}
        isMissing={isMissing}
        disabled={busy}
      />
      <View style={styles.part}>
        <Problem text={problem?.text ?? null} isUnsure={problem?.isUnsure ?? false} />
        <Button
          look={mine ? "second" : "main"}
          label={t("en", "join.ask")}
          busy={busy}
          onPress={() => void onAsk()}
        />
        <Button look="quiet" label={t("en", "action.notNow")} disabled={busy} onPress={go.back} />
      </View>
    </Screen>
  );
}
