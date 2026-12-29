import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { useDrafts } from "../../lib/drafts";
import { useLocale } from "../../lib/signed-in";
import { useGo } from "../../navigation/go";
import {
  Button,
  Card,
  Empty,
  Problem,
  SaveButton,
  Screen,
  Text,
  useForm,
  WhenLoaded,
} from "../../ui";
import { useSaved, type Saved } from "../daily/use-saved";
import { momentInWords } from "../daily/words";

import {
  answersOf,
  inShort,
  isNothing,
  NO_ANSWERS,
  saysTheSame,
  toSend,
  whyNoteTooLong,
  type Answers,
} from "./answers";
import { CheckInFields } from "./CheckInFields";
import { draftOf } from "./OneCheckInScreen";

import type { ScreenProps } from "../../features/types";
import type { CheckIn } from "@familia/domain";

/** The form of the check-in once more, with what was answered. */
export function CorrectCheckInScreen({ route }: ScreenProps<{ id: string }>) {
  const { id } = route.params;
  const one = useSaved(() => api.getCheckIn(id), t("en", "journal.one.loadFailed"));
  const hasChanges = useDrafts().all.get(draftOf(id))?.values !== undefined;
  return (
    <Screen>
      <WhenLoaded of={one}>
        {(saved) =>
          saved === "gone" && !hasChanges ? (
            <Empty text={t("en", "journal.one.notFound")} />
          ) : (
            <CorrectForm id={id} saved={saved === "gone" ? null : saved} learn={one.learn} />
          )
        }
      </WhenLoaded>
    </Screen>
  );
}

/** `saved` is null if it was deleted elsewhere. What they entered then stays to be read. */
function CorrectForm({
  id,
  saved,
  learn,
}: {
  id: string;
  saved: CheckIn | null;
  learn: (err: unknown) => Promise<Saved<CheckIn> | null>;
}) {
  const locale = useLocale();
  const go = useGo();
  const before = saved ? answersOf(saved) : NO_ANSWERS;
  const form = useForm({
    name: draftOf(id),
    /** `since`: the version of the check-in that it corrects. */
    start: { answers: before, since: saved?.updatedAt ?? "" },
    check: ({ answers }) => {
      if (isNothing(answers)) return { field: null, message: t("en", "journal.edit.nothing") };
      const tooLong = whyNoteTooLong(answers);
      return tooLong ? { field: "answers", message: tooLong } : null;
    },
    save: async ({ answers, since }) => {
      try {
        await api.updateCheckIn(id, { ...toSend(answers), ifUpdatedAt: since });
      } catch (err) {
        const now = await learn(err);
        // Then it was their own correction, of which the answer was lost.
        if (now && now !== "gone" && saysTheSame(answers, answersOf(now))) return;
        throw err;
      }
    },
    explain: async (err) => {
      const now = await learn(err);
      if (!now) return null;
      return t("en", now === "gone" ? "journal.edit.gone" : "journal.edit.changed");
    },
    onSaved: go.back,
  });
  const { answers, since } = form.values;

  const isOlder = saved !== null && since !== saved.updatedAt;
  const isSame = saysTheSame(answers, before);
  const { discard } = form;
  useEffect(() => {
    if (isOlder && isSame) discard();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `discard` is new each time
  }, [isOlder, isSame]);

  if (!saved) {
    return (
      <>
        <Problem text={t("en", "journal.edit.gone")} />
        <CheckInFields answers={answers} onChange={() => {}} problem={null} disabled />
        <Button
          look="second"
          label={t("en", "form.discard")}
          onPress={() => {
            discard();
            go.back();
          }}
        />
      </>
    );
  }

  function onMine(now: CheckIn) {
    form.set({ since: now.updatedAt });
    void form.submit();
  }

  return (
    <>
      <Text>{t("en", "journal.edit.intro", { when: momentInWords(locale, saved.scoredAt) })}</Text>
      <CheckInFields
        answers={answers}
        saved={before}
        onChange={(some: Partial<Answers>) => form.set({ answers: { ...answers, ...some } })}
        problem={form.problemOf("answers")}
        disabled={form.busy}
      />
      {isOlder && !isSame ? (
        <WhichOne
          saved={saved}
          busy={form.busy}
          problem={form.problem}
          onMine={() => onMine(saved)}
          onSaved={discard}
        />
      ) : (
        <>
          <SaveButton
            form={{
              ...form,
              // Nothing to send if it says what is saved.
              submit: async () => (isSame ? (discard(), go.back(), true) : form.submit()),
            }}
            label={t("en", "action.save")}
          />
          {isSame ? null : (
            <Button
              look="second"
              label={t("en", "form.discard")}
              disabled={form.busy}
              onPress={() => {
                discard();
                go.back();
              }}
            />
          )}
        </>
      )}
    </>
  );
}

/** Asks which one to keep, when what is saved says something else than what they entered. */
function WhichOne({
  saved,
  busy,
  problem,
  onMine,
  onSaved,
}: {
  saved: CheckIn;
  busy: boolean;
  problem: string | null;
  onMine: () => void;
  onSaved: () => void;
}) {
  const question = t("en", "journal.edit.changed");
  return (
    <Card style={styles.card}>
      <Problem text={question} />
      {problem === question ? null : <Problem text={problem} />}
      <View>
        <Text style={styles.name}>{t("en", "journal.edit.changed.there")}</Text>
        <Text>{inShort(saved)}</Text>
        {saved.freeText?.trim() ? <Text>{saved.freeText}</Text> : null}
      </View>
      <Button
        look="second"
        label={t("en", "journal.edit.changed.mine")}
        busy={busy}
        onPress={onMine}
      />
      <Button
        look="second"
        label={t("en", "journal.edit.changed.theirs")}
        disabled={busy}
        onPress={onSaved}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.s3 },
  name: { fontWeight: "500" },
});
