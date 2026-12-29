import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { useDrafts } from "../../lib/drafts";
import { whyFailed } from "../../lib/why-failed";
import {
  Button,
  colors,
  Filters,
  Heading,
  Problem,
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
      {said ? <Text strong>{said}</Text> : null}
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
    <View style={styles.list}>
      {/* With only one there is nothing to look for. */}
      {all.length > 1 || onlyMarked ? (
        <Filters
          label={t("en", "pregnancy.checkIns")}
          choices={[
            { value: "all", label: t("en", "phone.body.checkIns.all") },
            { value: "marked", label: t("en", "phone.body.checkIns.marked") },
          ]}
          value={onlyMarked ? "marked" : "all"}
          onChange={(value) => setOnlyMarked(value === "marked")}
        />
      ) : null}
      {wanted.length === 0 ? (
        <Text emphasis="secondary">{t("en", "pregnancy.checkIns.noneMarked")}</Text>
      ) : null}
      <View>
        {shown.map((checkIn, at) => (
          <View key={checkIn.id} style={at > 0 && styles.next}>
            <OneDay checkIn={checkIn} {...rest} />
          </View>
        ))}
      </View>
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

/** What they said about one day, whether their doctor should hear of it, and the way to delete it. */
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
    <View style={styles.day}>
      <View style={styles.head}>
        <View style={styles.date}>
          <Heading level={3}>{date}</Heading>
        </View>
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
        />
      </View>
      {answersInWords(checkIn).map((line) => (
        <Text key={line}>{line}</Text>
      ))}
      {note ? <Text emphasis="secondary">{note}</Text> : null}
      <Switch
        isOn={tellDoctor}
        busy={busy}
        label={t("en", "pregnancy.checkIns.mark")}
        accessibilityLabel={t("en", "pregnancy.checkIns.markOf", { date })}
        onChange={() => void onMark()}
      />
      <Problem text={problem} />
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.s3 },
  next: { borderTopWidth: 1, borderTopColor: colors.hairline },
  day: { gap: space.s1, paddingVertical: space.s3 },
  head: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: space.s3 },
  date: { flexGrow: 1, flexShrink: 1 },
});
