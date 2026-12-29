import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { useDrafts } from "../../lib/drafts";
import { whyFailed } from "../../lib/why-failed";
import {
  Button,
  Checkbox,
  colors,
  Fold,
  Heading,
  Problem,
  Rows,
  Said,
  Switch,
  Text,
  useLoad,
  WhenLoaded,
} from "../../ui";
import { AskFirst } from "../cycle/parts/AskFirst";
import { goneIsFine } from "../cycle/parts/use-ask";
import { useOnceSaved } from "../cycle/parts/use-once-saved";
import { say } from "../cycle/parts/use-page";

import { checkInDraft } from "./drafts";
import { useDateInWords } from "./words";

import type { PregnancyCheckIn } from "@familia/domain";

/** More would make the screen very long. The rest comes with one tap. */
const SHOWN_AT_FIRST = 3;

/** The answers of one day, in words. */
export function answersInWords({ feeling, pains, pain, movement }: PregnancyCheckIn): string[] {
  return [
    feeling &&
      t("en", "pregnancy.checkIns.feeling", { answer: t("en", `pregnancy.feeling.${feeling}`) }),
    pains.length > 0 &&
      t("en", "pregnancy.checkIns.pains", {
        answer: pains.map((one) => t("en", `pregnancy.pains.${one}`)).join(", "),
      }),
    // 0 is an answer.
    pain !== null && t("en", "phone.body.checkIns.pain", { answer: pain }),
    movement &&
      t("en", "pregnancy.checkIns.movement", {
        answer: t("en", `pregnancy.movement.${movement}`),
      }),
  ].filter((line) => typeof line === "string");
}

/**
 * The same as short as it can be, for a closed row and for right after saving. In a list it leaves
 * the movement and the note to the open row, unless there is nothing else.
 */
export function inShort(
  { feeling, pains, pain, movement, note }: Omit<PregnancyCheckIn, "id" | "day" | "updatedAt">,
  all = false,
): string[] {
  const few = [
    feeling && t("en", `pregnancy.feeling.${feeling}`),
    // 0 is an answer.
    pain !== null && t("en", "phone.body.pain", { pain }),
    pains.length > 0 && pains.map((one) => t("en", `pregnancy.pains.${one}`)).join(", "),
  ].filter((part) => typeof part === "string");
  if (few.length > 0 && !all) return few;
  const more = [
    movement &&
      t("en", "pregnancy.checkIns.movement", {
        answer: t("en", `pregnancy.movement.${movement}`),
      }),
    note && t("en", "journal.hasNote"),
  ].filter((part) => typeof part === "string");
  return [...few, ...more];
}

/** On one line, with a dot before each part but the first. No line ends with a dot. */
export const onOneLine = (parts: readonly string[]): string => parts.join(" \u00b7\u00a0");

/** All of one pregnancy. For another one, give it another `key`. */
export function CheckIns({
  pregnancyId,
  isInFold = false,
}: {
  pregnancyId: string;
  /** Inside of something that they opened already: then each day is open, and not one more box. */
  isInFold?: boolean;
}) {
  const checkIns = useLoad(
    () => api.listPregnancyCheckIns(pregnancyId),
    t("en", "pregnancy.checkIns.loadFailed"),
  );
  const [said, setSaid] = useState<string | null>(null);
  // They can leave the check-in before it is saved. Then it is not in the list yet.
  const isSaving = useDrafts().all.get(checkInDraft(pregnancyId))?.busy === true;
  useOnceSaved(isSaving, () => void checkIns.reload());
  return (
    <>
      <Said text={said} />
      <WhenLoaded of={checkIns}>
        {(all) => (
          <List
            all={all}
            isInFold={isInFold}
            pregnancyId={pregnancyId}
            reload={checkIns.reload}
            onDeleted={async () => {
              // Reads it aloud again for a second one.
              setSaid(null);
              await checkIns.reload();
              setSaid(t("en", "pregnancy.checkIns.deleted"));
            }}
          />
        )}
      </WhenLoaded>
    </>
  );
}

function List({
  all,
  isInFold,
  ...rest
}: {
  all: PregnancyCheckIn[];
  isInFold: boolean;
  pregnancyId: string;
  reload: () => Promise<void>;
  onDeleted: () => Promise<void>;
}) {
  const [onlyMarked, setOnlyMarked] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const { day } = useDateInWords();
  if (all.length === 0) {
    return <Text emphasis="secondary">{t("en", "pregnancy.checkIns.none")}</Text>;
  }
  const wanted = onlyMarked ? all.filter(({ tellDoctor }) => tellDoctor) : all;
  const shown = showAll ? wanted : wanted.slice(0, SHOWN_AT_FIRST);
  return (
    <View style={styles.list}>
      {/* With only one there is nothing to look for. */}
      {all.length > 1 || onlyMarked ? (
        // Not `Filters`: with large text the second of two would be cut off. This one wraps.
        <Checkbox
          label={t("en", "phone.body.checkIns.only")}
          isOn={onlyMarked}
          onChange={setOnlyMarked}
        />
      ) : null}
      {wanted.length === 0 ? (
        <Text emphasis="secondary">{t("en", "pregnancy.checkIns.noneMarked")}</Text>
      ) : null}
      {isInFold ? (
        <View>
          {shown.map((checkIn, at) => (
            <View key={checkIn.id} style={[styles.day, at > 0 && styles.next]}>
              <Heading level={3}>{day(checkIn.day)}</Heading>
              <OneDay checkIn={checkIn} {...rest} />
            </View>
          ))}
        </View>
      ) : shown.length > 0 ? (
        <Rows>
          {shown.map((checkIn) => {
            const date = day(checkIn.day);
            const says = [
              ...inShort(checkIn),
              ...(checkIn.tellDoctor ? [t("en", "phone.body.checkIns.marked")] : []),
            ];
            return (
              <Fold
                key={checkIn.id}
                title={date}
                summary={onOneLine(says)}
                accessibilityLabel={[date, ...says].join(", ")}
              >
                <OneDay checkIn={checkIn} {...rest} />
              </Fold>
            );
          })}
        </Rows>
      ) : null}
      {shown.length < wanted.length ? (
        <Button
          look="second"
          label={t("en", "pregnancy.checkIns.all", { count: wanted.length })}
          onPress={() => setShowAll(true)}
        />
      ) : null}
    </View>
  );
}

/**
 * Below the date of a day: what they said, whether their doctor should hear of it, and the way to
 * delete it.
 */
function OneDay({
  pregnancyId,
  checkIn,
  reload,
  onDeleted,
}: {
  pregnancyId: string;
  checkIn: PregnancyCheckIn;
  reload: () => Promise<void>;
  onDeleted: () => Promise<void>;
}) {
  const { day } = useDateInWords();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const date = day(checkIn.day);
  const { id, tellDoctor, note } = checkIn;

  async function onMark() {
    setBusy(true);
    setProblem(null);
    try {
      await api.markPregnancyCheckIn(pregnancyId, id, !tellDoctor);
      await reload();
    } catch (err) {
      setProblem(say(whyFailed(err, t("en", "pregnancy.checkIns.markFailed"))));
    }
    setBusy(false);
  }

  return (
    <>
      <View style={styles.answers}>
        {answersInWords(checkIn).map((line) => (
          <Text key={line}>{line}</Text>
        ))}
        {note ? <Text>{note}</Text> : null}
      </View>
      <Switch
        isOn={tellDoctor}
        busy={busy}
        label={t("en", "pregnancy.checkIns.mark")}
        accessibilityLabel={t("en", "pregnancy.checkIns.markOf", { date })}
        onChange={() => void onMark()}
      />
      <Problem text={problem} />
      <AskFirst
        look="quiet"
        open={t("en", "pregnancy.checkIns.delete")}
        label={t("en", "pregnancy.checkIns.deleteOf", { date })}
        title={t("en", "pregnancy.checkIns.deleteTitle")}
        text={t("en", "pregnancy.checkIns.deleteAbout")}
        yes={t("en", "pregnancy.checkIns.delete")}
        no={t("en", "pregnancy.checkIns.keep")}
        failed={t("en", "pregnancy.deleteFailed")}
        send={() => api.deletePregnancyCheckIn(pregnancyId, id).catch(goneIsFine)}
        isDone={async () =>
          (await api.listPregnancyCheckIns(pregnancyId)).every((one) => one.id !== id)
        }
        onDone={onDeleted}
        reload={reload}
      />
    </>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.s3 },
  next: { borderTopWidth: 1, borderTopColor: colors.hairline },
  day: { gap: space.s2, paddingVertical: space.s4 },
  answers: { gap: space.s1 },
});
