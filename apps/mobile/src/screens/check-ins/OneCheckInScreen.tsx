import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { useDrafts } from "../../lib/drafts";
import { useLocale } from "../../lib/signed-in";
import { useGo } from "../../navigation/go";
import { Button, Card, Empty, Screen, Text, WhenLoaded } from "../../ui";
import { Removal } from "../daily/Removal";
import { useSaved } from "../daily/use-saved";
import { momentInWords } from "../daily/words";

import { nameOf, scoreInWords, symptomInWords } from "./answers";

import type { ScreenProps } from "../../features/types";
import type { CheckIn, CheckInQuestion } from "@familia/domain";

/** Under which the changes of one are kept until they are saved. */
export const draftOf = (id: string) => `check-in:${id}`;

const DELETE = {
  open: "journal.delete",
  title: "journal.delete.title",
  about: "journal.delete.about",
  yes: "journal.delete.yes",
  no: "journal.delete.no",
  failed: "journal.delete.failed",
  unsure: "journal.delete.unsure",
  notYet: "journal.delete.notYet",
  done: "journal.left.deleted",
  leftFailed: "journal.left.notDeleted",
  leftUnsure: "journal.left.deleteUnsure",
} as const;

/** All that was said in one check-in, and the way to correct or delete it. */
export function OneCheckInScreen({ route }: ScreenProps<{ id: string }>) {
  const { id } = route.params;
  const go = useGo();
  const { all, forget } = useDrafts();
  const one = useSaved(() => api.getCheckIn(id), t("en", "journal.one.loadFailed"));
  // Not while a correction of it is on its way.
  const { busy = false } = all.get(draftOf(id)) ?? {};
  return (
    <Screen>
      <WhenLoaded of={one}>
        {(saved) =>
          saved === "gone" ? (
            <Empty text={t("en", "journal.one.notFound")} />
          ) : (
            <>
              <Details saved={saved} />
              <Button
                label={t("en", "journal.correct")}
                onPress={() => go.to("CorrectCheckIn", { id })}
              />
              <Removal
                words={DELETE}
                disabled={busy}
                remove={() => api.deleteCheckIn(id)}
                look={() => api.getCheckIn(id)}
                onGone={() => {
                  // What they were correcting in it has nowhere to go.
                  forget(draftOf(id));
                  go.back();
                }}
              />
            </>
          )
        }
      </WhenLoaded>
    </Screen>
  );
}

function Details({ saved }: { saved: CheckIn }) {
  const locale = useLocale();
  // The three that everyone is asked, also without an answer: that is not a 0.
  const asked: CheckInQuestion[] = ["pain", "mental", "energy"];
  if (saved.physical !== null) asked.push("physical");
  return (
    <Card style={styles.details}>
      <Said name={t("en", "journal.one.when")}>{momentInWords(locale, saved.scoredAt)}</Said>
      {asked.map((question) => (
        <Said key={question} name={nameOf(question)}>
          {/* eslint-disable-next-line security/detect-object-injection -- one of four names */}
          {scoreInWords(question, saved[question])}
        </Said>
      ))}
      {saved.symptoms.length > 0 ? (
        <Said name={t("en", "journal.symptoms")}>
          {saved.symptoms.map(symptomInWords).join(", ")}
        </Said>
      ) : null}
      {saved.freeText?.trim() ? <Said name={t("en", "journal.note")}>{saved.freeText}</Said> : null}
    </Card>
  );
}

/** Read out together, as "Pain, 7 of 10". */
function Said({ name, children }: { name: string; children: string }) {
  return (
    <View accessible>
      <Text variant="bodySmall" emphasis="secondary">
        {name}
      </Text>
      <Text>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({ details: { gap: space.s3 } });
