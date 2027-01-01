import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { Children, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { useDrafts } from "../../lib/drafts";
import { inOneLine } from "../../lib/one-line";
import { whyFailed } from "../../lib/why-failed";
import {
  Button,
  Checkbox,
  colors,
  Fold,
  InRows,
  IntoView,
  Problem,
  Rows,
  Said,
  Switch,
  Text,
  useLargeText,
  useLoad,
  WhenLoaded,
  VERY_LARGE,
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
 * The same as short as it can be, for a closed row and for right after saving. The movement is always
 * in it, whatever they answered: a row with only "Good" would hide that the baby moved less, and
 * leaving it out for some answers would be judging them. Of a note it says only that there is one.
 */
export function inShort({
  feeling,
  pains,
  pain,
  movement,
  note,
}: Omit<PregnancyCheckIn, "id" | "day" | "updatedAt">): string[] {
  return [
    feeling && t("en", `pregnancy.feeling.${feeling}`),
    // 0 is an answer.
    pain !== null && t("en", "phone.body.pain", { pain }),
    pains.length > 0 && pains.map((one) => t("en", `pregnancy.pains.${one}`)).join(", "),
    movement &&
      t("en", "pregnancy.checkIns.movement", {
        answer: t("en", `pregnancy.movement.${movement}`),
      }),
    note ? t("en", "journal.hasNote") : null,
  ].filter((part) => typeof part === "string");
}

/**
 * All of one pregnancy. For another one, give it another `key`. Put a `Whole` around it with its title:
 * then the page shows both once one is deleted.
 */
export function CheckIns({
  pregnancyId,
  isInFold = false,
}: {
  pregnancyId: string;
  /** Inside of something that they opened already: then the days have no box of their own. */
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
      {/* They may have been further down in the list, which is shorter now. */}
      {said ? (
        <IntoView>
          <Said text={said} />
        </IntoView>
      ) : null}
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
  const days = shown.map((checkIn) => {
    const date = day(checkIn.day);
    const says = [
      ...inShort(checkIn),
      ...(checkIn.tellDoctor ? [t("en", "phone.body.checkIns.marked")] : []),
    ];
    return (
      <Fold
        key={checkIn.id}
        title={date}
        summary={inOneLine(says)}
        accessibilityLabel={[date, ...says].join(", ")}
      >
        <OneDay checkIn={checkIn} {...rest} />
      </Fold>
    );
  });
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
      {shown.length === 0 ? null : isInFold ? <RowsInFold>{days}</RowsInFold> : <Rows>{days}</Rows>}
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
 * As `Rows`, inside of an open `Fold`: only the lines between them, from edge to edge, and no frame in
 * a frame. The words begin where those of the fold do.
 */
function RowsInFold({ children }: { children: ReactNode }) {
  const isVeryLarge = useLargeText(VERY_LARGE);
  return (
    <InRows value={true}>
      <View style={styles.flat}>
        {Children.toArray(children).map((row, at) => (
          <View key={at} style={[styles.line, isVeryLarge && styles.lineClose]}>
            {row}
          </View>
        ))}
      </View>
    </InRows>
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
  // As wide as the fold: it takes back the room that `Fold` has at its sides.
  flat: {
    marginHorizontal: -space.s4,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  line: { borderTopWidth: 1, borderTopColor: colors.hairline },
  // What is in `Rows` has narrower sides then, and the fold around them has not.
  lineClose: { paddingHorizontal: space.s4 - space.s3 },
  answers: { gap: space.s1 },
});
