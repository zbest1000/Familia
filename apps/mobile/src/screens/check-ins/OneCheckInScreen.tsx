import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { useDrafts } from "../../lib/drafts";
import { useLocale } from "../../lib/signed-in";
import { useGo } from "../../navigation/go";
import {
  Button,
  Empty,
  Fact,
  Facts,
  Lead,
  Part,
  Screen,
  Text,
  useDayInWords,
  WhenLoaded,
} from "../../ui";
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
  const inWords = useDayInWords();
  const { all, forget } = useDrafts();
  const one = useSaved(() => api.getCheckIn(id), t("en", "phone.day.checkInFailed"));
  // Not while a correction of it is on its way.
  const { busy = false } = all.get(draftOf(id)) ?? {};
  return (
    // Its own title is the day, once that is known.
    <Screen
      {...(one.data && one.data !== "gone"
        ? { head: "own", title: inWords(new Date(one.data.scoredAt)) }
        : { head: "page" })}
      parts
    >
      <WhenLoaded of={one}>
        {(saved) =>
          saved === "gone" ? (
            <Empty text={t("en", "journal.one.notFound")} />
          ) : (
            <>
              <Details saved={saved} />
              <View style={styles.next}>
                <Button
                  compact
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
              </View>
            </>
          )
        }
      </WhenLoaded>
    </Screen>
  );
}

function Details({ saved }: { saved: CheckIn }) {
  const locale = useLocale();
  const inWords = useDayInWords();
  // The three that everyone is asked, also without an answer: that is not a 0.
  const asked: CheckInQuestion[] = ["pain", "mental", "energy"];
  if (saved.physical !== null) asked.push("physical");
  const note = saved.freeText?.trim();
  return (
    <>
      <Lead
        name={inWords(new Date(saved.scoredAt))}
        below={momentInWords(locale, saved.scoredAt)}
      />
      <Facts>
        {asked.map((question) => (
          <Fact
            key={question}
            name={nameOf(question)}
            // eslint-disable-next-line security/detect-object-injection -- one of four names
            value={scoreInWords(question, saved[question])}
          />
        ))}
        <Fact
          name={t("en", "journal.symptoms")}
          value={saved.symptoms.map(symptomInWords).join(", ")}
        />
      </Facts>
      {note ? (
        <Part title={t("en", "journal.note")}>
          <Text selectable>{note}</Text>
        </Part>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  next: { flexDirection: "row", flexWrap: "wrap", gap: space.s3 },
});
