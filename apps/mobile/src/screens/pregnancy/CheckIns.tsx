import { t } from "@familia/copy";
import { isNotFound } from "@familia/sdk";
import { space } from "@familia/tokens";
import { useState } from "react";
import { StyleSheet } from "react-native";

import { api } from "../../lib/api";
import { useDrafts } from "../../lib/drafts";
import { whyFailed } from "../../lib/why-failed";
import { Button, Card, Heading, Problem, Text, useLoad, WhenLoaded } from "../../ui";
import { AskFirst } from "../cycle/parts/AskFirst";
import { useOnceSaved } from "../cycle/parts/use-once-saved";
import { say } from "../cycle/parts/use-page";

import { checkInDraft } from "./drafts";
import { Toggle } from "./Toggle";
import { useDateInWords } from "./words";

import type { PregnancyCheckIn } from "@familia/domain";

/** More would make the screen very long. The rest comes with one tap. */
const SHOWN_AT_FIRST = 7;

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
    pain !== null && t("en", "pregnancy.checkIns.pain", { answer: pain }),
    movement &&
      t("en", "pregnancy.checkIns.movement", {
        answer: t("en", `pregnancy.movement.${movement}`),
      }),
  ].filter((line) => typeof line === "string");
}

/** All of one pregnancy. For another one, give it another `key`. */
export function CheckIns({ pregnancyId }: { pregnancyId: string }) {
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
      {said ? <Text>{said}</Text> : null}
      <WhenLoaded of={checkIns}>
        {(all) => (
          <List
            all={all}
            pregnancyId={pregnancyId}
            reload={checkIns.reload}
            onDeleted={async () => {
              setSaid(say(t("en", "pregnancy.checkIns.deleted")));
              await checkIns.reload();
            }}
          />
        )}
      </WhenLoaded>
    </>
  );
}

function List({
  all,
  ...rest
}: {
  all: PregnancyCheckIn[];
  pregnancyId: string;
  reload: () => Promise<void>;
  onDeleted: () => Promise<void>;
}) {
  const [onlyMarked, setOnlyMarked] = useState(false);
  const [showAll, setShowAll] = useState(false);
  if (all.length === 0) {
    return <Text emphasis="secondary">{t("en", "pregnancy.checkIns.none")}</Text>;
  }
  const wanted = onlyMarked ? all.filter(({ tellDoctor }) => tellDoctor) : all;
  const shown = showAll ? wanted : wanted.slice(0, SHOWN_AT_FIRST);
  return (
    <>
      <Toggle
        isOn={onlyMarked}
        label={t("en", "pregnancy.checkIns.onlyMarked")}
        onPress={() => setOnlyMarked(!onlyMarked)}
      />
      {wanted.length === 0 ? (
        <Text emphasis="secondary">{t("en", "pregnancy.checkIns.noneMarked")}</Text>
      ) : null}
      {shown.map((checkIn) => (
        <OneDay key={checkIn.id} checkIn={checkIn} {...rest} />
      ))}
      {shown.length < wanted.length ? (
        <Button
          look="second"
          label={t("en", "pregnancy.checkIns.all", { count: wanted.length })}
          onPress={() => setShowAll(true)}
        />
      ) : null}
    </>
  );
}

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
    <Card style={styles.card}>
      <Heading level={3}>{date}</Heading>
      {answersInWords(checkIn).map((line) => (
        <Text key={line}>{line}</Text>
      ))}
      {note ? <Text>{note}</Text> : null}
      <Toggle
        isOn={tellDoctor}
        disabled={busy}
        label={t("en", "pregnancy.checkIns.mark")}
        accessibilityLabel={t("en", "pregnancy.checkIns.markOf", { date })}
        onPress={() => void onMark()}
      />
      <Problem text={problem} />
      <AskFirst
        open={t("en", "pregnancy.checkIns.delete")}
        label={t("en", "pregnancy.checkIns.deleteOf", { date })}
        title={t("en", "pregnancy.checkIns.deleteTitle")}
        yes={t("en", "pregnancy.checkIns.delete")}
        no={t("en", "pregnancy.checkIns.keep")}
        failed={t("en", "pregnancy.deleteFailed")}
        onYes={async () => {
          try {
            await api.deletePregnancyCheckIn(pregnancyId, id);
          } catch (err) {
            // Gone already is what they asked for.
            if (!isNotFound(err)) throw err;
          }
          await onDeleted();
        }}
      >
        <Text>{t("en", "pregnancy.checkIns.deleteAbout")}</Text>
      </AskFirst>
    </Card>
  );
}

const styles = StyleSheet.create({ card: { gap: space.s2 } });
