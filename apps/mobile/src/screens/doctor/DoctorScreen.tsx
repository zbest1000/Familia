import { t } from "@familia/copy";
import { MOST_OPEN_DOCTOR_SHARES, type DoctorShare, type DoctorShares } from "@familia/domain";
import { doctorSectionInWords } from "@familia/records";
import { isNotFound, mayHaveWorked } from "@familia/sdk";
import { useState } from "react";
import { View } from "react-native";

import { api } from "../../lib/api";
import { useDates } from "../../lib/me/dates";
import { whyNotSurelySaved } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import {
  Button,
  Buttons,
  Card,
  Fact,
  Facts,
  Fold,
  Part,
  Row,
  Rows,
  Screen,
  Text,
  useLoad,
  WhenLoaded,
} from "../../ui";
import { WordHere, type Word } from "../family/parts";
import { AskFirst } from "../me/parts";

import { styles } from "./parts";

/** What the person shows to doctors now, and what they showed before. */
export function DoctorScreen() {
  const loaded = useLoad(() => api.doctorShares(), t("en", "doctor.loadFailed"));
  const [word, setWord] = useState<Word | null>(null);

  async function onEnd(id: string) {
    setWord(null);
    try {
      await api.endDoctorShare(id);
    } catch (err) {
      // Gone already is what they wanted.
      if (!isNotFound(err)) {
        // The list then says whether it is over.
        if (mayHaveWorked(err)) void loaded.refresh();
        throw err;
      }
    }
    setWord((last) => ({ done: t("en", "doctor.share.end.done"), count: (last?.count ?? 0) + 1 }));
    await loaded.refresh();
  }

  return (
    <Screen intro={t("en", "doctor.intro")} refresh={loaded.refresh} parts>
      <WordHere word={word} />
      <WhenLoaded of={loaded}>{(data) => <Shares data={data} onEnd={onEnd} />}</WhenLoaded>
    </Screen>
  );
}

function Shares({
  data: { shares, waiting },
  onEnd,
}: {
  data: DoctorShares;
  onEnd: (id: string) => Promise<void>;
}) {
  const go = useGo();
  const open = shares.filter(({ state }) => state === "open");
  const past = shares.filter(({ state }) => state !== "open");
  return (
    <>
      <View style={styles.part}>
        {open.length >= MOST_OPEN_DOCTOR_SHARES ? (
          <Text strong>{t("en", "doctor.new.tooMany")}</Text>
        ) : (
          <Button label={t("en", "doctor.new")} onPress={() => go.to("DoctorNew")} />
        )}
        <Rows>
          <Row
            kind="doctor"
            title={t("en", "doctor.inbox")}
            note={
              waiting === 0
                ? t("en", "doctor.inbox.about")
                : waiting === 1
                  ? t("en", "doctor.inbox.waiting.one")
                  : t("en", "doctor.inbox.waiting.many", { count: waiting })
            }
            onPress={() => go.to("DoctorNotes")}
          />
        </Rows>
      </View>
      <Part title={t("en", "doctor.shares")}>
        {open.length === 0 ? (
          <Text emphasis="secondary">{t("en", "doctor.shares.none")}</Text>
        ) : (
          open.map((share) => <Open key={share.id} share={share} onEnd={onEnd} />)
        )}
      </Part>
      {past.length > 0 ? (
        <Fold title={t("en", "doctor.shares.past")} summary={String(past.length)}>
          <Facts>
            {past.map((share) => (
              <Past key={share.id} share={share} />
            ))}
          </Facts>
        </Fold>
      ) : null}
    </>
  );
}

function useOpenings({ openings, lastOpenedAt }: DoctorShare): string {
  const { moment } = useDates();
  if (openings === 0 || !lastOpenedAt) return t("en", "doctor.share.openings.none");
  const time = moment(lastOpenedAt);
  return openings === 1
    ? t("en", "doctor.share.openings.one", { time })
    : t("en", "doctor.share.openings.many", { count: openings, time });
}

/** One that a doctor can open now. Of the sensitive ones only how many, and never which. */
function Open({ share, onEnd }: { share: DoctorShare; onEnd: (id: string) => Promise<void> }) {
  const go = useGo();
  const { moment } = useDates();
  const { id, sections, sensitive, createdAt, expiresAt } = share;
  const time = moment(createdAt);
  const parts = [
    ...sections.map(doctorSectionInWords),
    ...(sensitive === 0
      ? []
      : [
          sensitive === 1
            ? t("en", "doctor.share.sensitive.one")
            : t("en", "doctor.share.sensitive.many", { count: sensitive }),
        ]),
  ];
  return (
    <Card style={styles.part}>
      <View style={styles.near}>
        <Text strong>{t("en", "doctor.share.until", { time: moment(expiresAt) })}</Text>
        <Text variant="bodySmall" emphasis="secondary">
          {t("en", "doctor.share.made", { time })}
        </Text>
      </View>
      <View style={styles.near}>
        {parts.map((part) => (
          <Text key={part}>{part}</Text>
        ))}
      </View>
      <Text emphasis="secondary">{useOpenings(share)}</Text>
      <Buttons>
        <Button
          look="second"
          label={t("en", "doctor.share.show")}
          accessibilityLabel={t("en", "doctor.share.showOf", { time })}
          onPress={() => go.to("DoctorReady", { id })}
        />
        <AskFirst
          opener="quiet"
          open={t("en", "doctor.share.end")}
          label={t("en", "doctor.share.endOf", { time })}
          title={t("en", "doctor.share.end.sure")}
          text={t("en", "doctor.share.end.means")}
          yes={t("en", "doctor.share.end")}
          no={t("en", "doctor.share.end.no")}
          why={(err) =>
            whyNotSurelySaved(err, {
              failed: t("en", "doctor.share.end.failed"),
              unsure: t("en", "privacy.withdraw.unsure"),
            })
          }
          onYes={() => onEnd(id)}
        />
      </Buttons>
    </Card>
  );
}

function Past({ share }: { share: DoctorShare }) {
  const { moment } = useDates();
  const { state, createdAt, expiresAt } = share;
  const openings = useOpenings(share);
  return (
    <Fact
      name={t("en", "doctor.share.made", { time: moment(createdAt) })}
      value={
        state === "locked"
          ? t("en", "doctor.share.locked")
          : state === "ended"
            ? t("en", "doctor.share.ended")
            : t("en", "doctor.share.expired", { time: moment(expiresAt) })
      }
      about={openings}
    />
  );
}
