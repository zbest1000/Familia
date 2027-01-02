import { t } from "@familia/copy";
import {
  DOCTOR_SHARE_HOURS,
  DOCTOR_SHARE_TIMES,
  DoctorShareSection,
  type DoctorShareChoices,
  type DoctorShareSecret,
} from "@familia/domain";
import { doctorSectionInWords, isShownToDoctor } from "@familia/records";
import { doctorShareProblem, mayHaveWorked } from "@familia/sdk";
import { useState } from "react";
import { AccessibilityInfo, View } from "react-native";

import { api } from "../../lib/api";
import { useFreshAuth } from "../../lib/me/fresh-auth";
import { useHere } from "../../lib/use-here";
import { whyFailed } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import {
  Button,
  IntoView,
  ManyChoices,
  OneChoice,
  Problem,
  Screen,
  Text,
  useLoad,
  WhenLoaded,
} from "../../ui";

import { Handover } from "./Handover";
import { styles } from "./parts";
import { SensitiveChoices } from "./SensitiveChoices";

/** Choosing what a doctor can see. Nothing is chosen beforehand, and no draft is kept. */
export function DoctorNewScreen() {
  const go = useGo();
  const { withFreshAuth, freshAuth } = useFreshAuth();
  const loaded = useLoad(() => api.doctorShareChoices(), t("en", "doctor.loadFailed"));
  /** Only here, until they leave. See `Handover`. */
  const [secret, setSecret] = useState<DoctorShareSecret | null>(null);

  if (secret) {
    return (
      <Screen title={t("en", "doctor.ready.title")} resetOn="ready">
        <Handover secret={secret} onClose={go.back} />
      </Screen>
    );
  }
  return (
    <Screen
      intro={[t("en", "doctor.new.intro"), t("en", "doctor.new.neverIn")].join(" ")}
      mustKnow={t("en", "doctor.new.alwaysIn")}
      resetOn="form"
    >
      {freshAuth}
      <View style={freshAuth ? styles.away : undefined}>
        <WhenLoaded of={loaded}>
          {(choices) => (
            <Form
              choices={choices}
              reload={loaded.reload}
              withFreshAuth={withFreshAuth}
              onMade={setSecret}
            />
          )}
        </WhenLoaded>
      </View>
    </Screen>
  );
}

function Form({
  choices,
  reload,
  withFreshAuth,
  onMade,
}: {
  choices: DoctorShareChoices;
  reload: () => Promise<void>;
  withFreshAuth: ReturnType<typeof useFreshAuth>["withFreshAuth"];
  onMade: (secret: DoctorShareSecret) => void;
}) {
  const go = useGo();
  const [sections, setSections] = useState<DoctorShareSection[]>([]);
  const [chosen, setChosen] = useState<string[]>([]);
  const [hours, setHours] = useState<number>(DOCTOR_SHARE_HOURS.usual);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ text: string; isUnsure: boolean } | null>(null);
  const isHere = useHere();
  const { items, hasUnchecked } = choices;
  const isShown = items.filter((item) => isShownToDoctor(item, sections, chosen));
  const leftOut = items.length - isShown.length;

  function say(text: string, isUnsure = false) {
    setProblem({ text, isUnsure });
    AccessibilityInfo.announceForAccessibility(text);
  }

  async function onMake() {
    setProblem(null);
    if (sections.length === 0) return say(t("en", "doctor.new.needed"));
    setBusy(true);
    try {
      const made = await withFreshAuth(() =>
        api.makeDoctorShare({
          // In the order of the page, whatever they pressed first.
          sections: DoctorShareSection.options.filter((one) => sections.includes(one)),
          includeSensitive: isShown.map(({ kind, id }) => ({ kind, id })),
          hours,
        }),
      );
      if (made && isHere()) return onMade(made.result.secret);
    } catch (err) {
      const why = await doctorShareProblem(err);
      if (why === "share_choice_changed") {
        await reload();
        say(t("en", "doctor.new.changed"));
      } else if (why === "too_many_shares") say(t("en", "doctor.new.tooMany"));
      else if (mayHaveWorked(err)) say(t("en", "phone.doctor.new.unsure"), true);
      else say(whyFailed(err, t("en", "doctor.new.failed")));
    }
    setBusy(false);
  }

  return (
    <View style={styles.parts}>
      <View style={styles.part}>
        <ManyChoices
          stacked
          label={t("en", "doctor.new.parts")}
          choices={DoctorShareSection.options.map((section) => ({
            value: section,
            label: doctorSectionInWords(section),
          }))}
          values={sections}
          onChange={(next) => {
            setProblem(null);
            setSections(next);
          }}
          disabled={busy}
        />
        <Text variant="bodySmall" emphasis="secondary">
          {t("en", "doctor.new.notes.about")}
        </Text>
      </View>
      {items.length > 0 ? (
        <View style={styles.part}>
          <SensitiveChoices
            items={items}
            about={t("en", "doctor.new.sensitive.about")}
            isOff={({ section }) => section !== null && !sections.includes(section)}
            offText={t("en", "doctor.new.sensitive.sectionOff")}
            withNotes={sections.includes("notes")}
            chosen={chosen}
            onChange={setChosen}
            disabled={busy}
          />
          {leftOut > 0 ? (
            <Text strong>
              {leftOut === 1
                ? t("en", "doctor.new.sensitive.leftOut.one")
                : t("en", "doctor.new.sensitive.leftOut.many", { count: leftOut })}
            </Text>
          ) : null}
        </View>
      ) : null}
      <OneChoice
        needed
        label={t("en", "doctor.new.hours")}
        choices={DOCTOR_SHARE_TIMES.map((time) => ({
          value: time as number,
          label: t("en", `doctor.new.hours.${time}`),
        }))}
        value={hours}
        onChange={(next) => setHours(next ?? hours)}
        disabled={busy}
      />
      {hasUnchecked ? <Text>{t("en", "doctor.new.unchecked")}</Text> : null}
      <View style={styles.part}>
        <Text strong>{t("en", "doctor.new.warning")}</Text>
        {problem ? (
          <IntoView key={problem.text}>
            <View style={styles.part}>
              <Problem text={problem.text} isUnsure={problem.isUnsure} />
              {problem.isUnsure ? (
                <Button look="second" label={t("en", "phone.doctor.new.look")} onPress={go.back} />
              ) : null}
            </View>
          </IntoView>
        ) : null}
        <Button
          label={t("en", "doctor.new.make")}
          busy={busy}
          busyLabel={t("en", "doctor.new.making")}
          onPress={() => void onMake()}
        />
      </View>
    </View>
  );
}
