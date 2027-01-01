import { t } from "@familia/copy";
import { useEffect } from "react";

import { api } from "../../lib/api";
import { useDrafts } from "../../lib/drafts";
import { useLocale } from "../../lib/signed-in";
import { useGo } from "../../navigation/go";
import { Button, Empty, Problem, SaveFoot, Screen, useForm, WhenLoaded } from "../../ui";
import { useSaved } from "../daily/use-saved";
import { momentInWords } from "../daily/words";

import {
  answersOf,
  isNothing,
  NO_ANSWERS,
  saysTheSame,
  toSend,
  whyNoteTooLong,
  type Answers,
} from "./answers";
import { CheckInFields } from "./CheckInFields";
import { draftOf } from "./OneCheckInScreen";
import { WhichOne } from "./WhichOne";

import type { ScreenProps } from "../../features/types";
import type { CheckIn } from "@familia/domain";

/** The form of the check-in once more, with what was answered. */
export function CorrectCheckInScreen({ route }: ScreenProps<{ id: string }>) {
  const { id } = route.params;
  const one = useSaved(() => api.getCheckIn(id), t("en", "phone.day.checkInFailed"));
  const hasChanges = useDrafts().all.get(draftOf(id))?.values !== undefined;
  const { data } = one;
  if (data === null || (data === "gone" && !hasChanges)) {
    return (
      <Screen head="compact">
        <WhenLoaded of={one}>{() => <Empty text={t("en", "journal.one.notFound")} />}</WhenLoaded>
      </Screen>
    );
  }
  return <CorrectForm id={id} saved={data === "gone" ? null : data} of={one} />;
}

/** `saved` is null if it was deleted elsewhere. What they entered then stays to be read. */
function CorrectForm({
  id,
  saved,
  of,
}: {
  id: string;
  saved: CheckIn | null;
  of: ReturnType<typeof useSaved<CheckIn>>;
}) {
  const { learn } = of;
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

  function leave() {
    discard();
    go.back();
  }
  const throwAway = (
    <Button
      look={saved ? "quiet" : "second"}
      label={t("en", "form.discard")}
      disabled={form.busy}
      onPress={leave}
    />
  );

  if (!saved) {
    return (
      <Screen head="compact">
        <Problem text={t("en", "journal.edit.gone")} />
        <CheckInFields
          answers={answers}
          onChange={() => {}}
          noteName="answers"
          problem={null}
          disabled
        />
        {throwAway}
      </Screen>
    );
  }

  const isAsked = isOlder && !isSame;
  function onMine(now: CheckIn) {
    form.set({ since: now.updatedAt });
    void form.submit();
  }
  const saving = {
    ...form,
    // Nothing to send if it says what is saved.
    submit: async (how?: { quietly?: boolean }) => (isSame ? (leave(), true) : form.submit(how)),
  };

  return (
    <Screen
      head="compact"
      intro={t("en", "journal.edit.intro", { when: momentInWords(locale, saved.scoredAt) })}
      foot={isAsked ? null : <SaveFoot form={saving} label={t("en", "action.save")} />}
    >
      <WhenLoaded of={of}>
        {() => (
          <CheckInFields
            answers={answers}
            saved={before}
            onChange={(some: Partial<Answers>) =>
              form.set({ answers: { ...form.now().answers, ...some } })
            }
            noteName="answers"
            problem={form.problemOf("answers")}
            disabled={form.busy}
          />
        )}
      </WhenLoaded>
      {isAsked ? (
        <WhichOne
          question={t("en", "journal.edit.changed")}
          saved={saved}
          busy={form.busy}
          problem={form.problem}
          isUnsure={form.isUnsure}
          onMine={() => onMine(saved)}
          onSaved={discard}
        />
      ) : null}
      {isAsked || isSame ? null : throwAway}
    </Screen>
  );
}
