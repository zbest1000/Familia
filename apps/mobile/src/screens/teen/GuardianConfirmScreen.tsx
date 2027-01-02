import { t, type CopyKey } from "@familia/copy";
import { GUARDIAN_STATEMENT, GuardianRelationship } from "@familia/domain";
import { guardianProblem, mayHaveWorked, type TeenPreview } from "@familia/sdk";
import { useCallback, useEffect, useState } from "react";
import { AccessibilityInfo, View } from "react-native";

import { isAdult } from "../../lib/adult";
import { api } from "../../lib/api";
import { fullName } from "../../lib/family/family";
import { useMe } from "../../lib/signed-in";
import { useHere } from "../../lib/use-here";
import { useLoad } from "../../lib/use-load";
import { whyNotSurelySaved } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import {
  Button,
  OneChoice,
  Part,
  Problem,
  Saved,
  Screen,
  Text,
  usePage,
  WhenLoaded,
} from "../../ui";
import { ScanOrPaste } from "../../ui/ScanOrPaste";
import { AgreeBox, styles } from "../family/parts";

/**
 * Where they are. The secret of the link is only here: never in the route, in a notice or in a log.
 * Leaving the page forgets it.
 */
type Step =
  /** `why`: the last link is of no use. */
  | { is: "looking"; why: string | null }
  | { is: "opened"; token: string }
  | { is: "done"; name: string };

/** From a teen's link to having confirmed their account. Only an adult has a way here. */
export const GuardianConfirmScreen = () =>
  isAdult(useMe()) ? (
    <Confirm />
  ) : (
    <Screen>
      <Text>{t("en", "phone.teen.adultsOnly")}</Text>
    </Screen>
  );

function Confirm() {
  const go = useGo();
  const [step, setStep] = useState<Step>({ is: "looking", why: null });
  const onOver = useCallback(() => {
    const why = t("en", "teen.confirm.over");
    setStep({ is: "looking", why });
    AccessibilityInfo.announceForAccessibility(why);
  }, []);
  if (step.is === "opened") {
    return (
      <Opened
        key={step.token}
        token={step.token}
        onOver={onOver}
        onDone={(name) => setStep({ is: "done", name })}
      />
    );
  }
  if (step.is === "done") {
    return (
      <Screen key="done" head="none">
        <Saved text={t("en", "teen.confirm.done", { name: step.name })}>
          <Button label={t("en", "teen.confirm.done.go")} onPress={go.back} />
        </Saved>
      </Screen>
    );
  }
  return (
    <Screen key="looking" intro={t("en", "phone.teen.how")} parts>
      {step.why ? <Problem text={step.why} /> : null}
      <ScanOrPaste path="/guardian" onToken={(token) => setStep({ is: "opened", token })} />
    </Screen>
  );
}

type OfLink = {
  token: string;
  /** This link is of no use to them. */
  onOver: () => void;
  onDone: (name: string) => void;
};

/** Who asks, which only someone with this link and an account can see. */
function Opened({ token, ...rest }: OfLink) {
  const { onOver } = rest;
  const loaded = useLoad<{ teen: TeenPreview | null }>(
    async () => {
      try {
        return { teen: await api.previewTeen(token) };
      } catch (err) {
        if ((await guardianProblem(err)) === "link_over") return { teen: null };
        throw err;
      }
    },
    t("en", "teen.confirm.loadFailed"),
  );
  const teen = loaded.data?.teen;
  useEffect(() => {
    if (teen === null) onOver();
  }, [teen, onOver]);
  if (!teen) {
    return (
      <Screen key="loading">
        <WhenLoaded of={loaded}>{() => null}</WhenLoaded>
      </Screen>
    );
  }
  return (
    <Screen
      key="opened"
      title={t("en", "teen.confirm.who", { name: fullName(teen), age: teen.age })}
      intro={t("en", "teen.confirm.asks")}
      parts
    >
      <Part title={t("en", "teen.confirm.youSee")}>
        <Text>{t("en", "teen.confirm.youSee.list")}</Text>
        <Text>{t("en", "teen.confirm.youSee.not")}</Text>
      </Part>
      <Part title={t("en", "teen.confirm.theySee")}>
        <Text>{t("en", "teen.confirm.theySee.list")}</Text>
        <Text>{t("en", "teen.confirm.until")}</Text>
      </Part>
      <Answer {...{ token, teen, ...rest }} />
    </Screen>
  );
}

const RELATIONSHIPS = GuardianRelationship.options.map((value) => ({
  value,
  label: t("en", `teen.relationship.${value}` as CopyKey),
}));

type Missing = "relationship" | "statement";

/** What they are to the teen, and what they say with it. Nothing is chosen for them. */
function Answer({ token, teen, onOver, onDone }: OfLink & { teen: TeenPreview }) {
  const go = useGo();
  const isHere = useHere();
  const { showField } = usePage();
  const name = fullName(teen);
  const [relationship, setRelationship] = useState<GuardianRelationship | undefined>();
  const [agrees, setAgrees] = useState(false);
  const [missing, setMissing] = useState<Missing | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ text: string; isUnsure: boolean } | null>(null);
  const whyMissing = (what: Missing) =>
    missing === what ? t("en", `teen.confirm.${what}.missing`) : null;

  function miss(what: Missing) {
    setMissing(what);
    showField(what, t("en", `teen.confirm.${what}.missing`));
  }

  async function onConfirm() {
    setProblem(null);
    if (!relationship) return miss("relationship");
    if (!agrees) return miss("statement");
    setBusy(true);
    try {
      await api.confirmTeen({ token, relationship, statement: GUARDIAN_STATEMENT });
    } catch (err) {
      const why = await guardianProblem(err);
      if (!isHere()) return undefined;
      if (why === "link_over") return onOver();
      const text =
        why === "text_changed"
          ? t("en", "phone.agree.changed")
          : why === "too_many_teens"
            ? t("en", "teen.confirm.tooMany")
            : whyNotSurelySaved(err, {
                failed: t("en", "teen.confirm.failed"),
                unsure: t("en", "teen.confirm.unsure"),
              });
      setProblem({ text, isUnsure: mayHaveWorked(err) });
      AccessibilityInfo.announceForAccessibility(text);
      return setBusy(false);
    }
    if (isHere()) onDone(name);
    return undefined;
  }

  return (
    <>
      <OneChoice
        name="relationship"
        label={t("en", "teen.confirm.relationship")}
        choices={RELATIONSHIPS}
        stacked
        value={relationship}
        onChange={(value) => {
          setRelationship(value);
          setMissing(null);
        }}
        problem={whyMissing("relationship")}
        disabled={busy}
      />
      <View style={styles.part}>
        <AgreeBox
          name="statement"
          label={t("en", "teen.confirm.statement", { name })}
          isOn={agrees}
          onChange={(isOn) => {
            setAgrees(isOn);
            setMissing(null);
          }}
          problem={whyMissing("statement")}
          disabled={busy}
        />
        <Text variant="bodySmall" emphasis="secondary">
          {t("en", "teen.notReviewed")}
        </Text>
      </View>
      <View style={styles.part}>
        <Problem text={problem?.text ?? null} isUnsure={problem?.isUnsure ?? false} />
        <Button label={t("en", "teen.confirm.yes")} busy={busy} onPress={() => void onConfirm()} />
        <Button look="quiet" label={t("en", "action.notNow")} disabled={busy} onPress={go.back} />
      </View>
    </>
  );
}
