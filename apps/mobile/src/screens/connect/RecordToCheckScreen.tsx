import { t, type CopyKey } from "@familia/copy";
import { isSensitive } from "@familia/domain";
import { label, marksOf, nameOf, rowsOf } from "@familia/records";
import {
  changedSince,
  connectProblem,
  isNotFound,
  mayHaveWorked,
  type ConnectKind,
  type OpenedToCheck,
} from "@familia/sdk";
import { useEffect, useState } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { useDates } from "../../lib/me/dates";
import { inOneLine } from "../../lib/one-line";
import { sayNext } from "../../lib/say-next";
import { useLoad } from "../../lib/use-load";
import { useSettled } from "../../lib/use-settled";
import { whyFailed } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import { callsFor } from "../../records/calls";
import { Cover } from "../../records/Cover";
import { Removal } from "../../records/Removal";
import { recordRoutes } from "../../records/routes";
import { useShown } from "../../records/use-shown";
import {
  Button,
  colors,
  Empty,
  Fact,
  Facts,
  IntoView,
  Note,
  Part,
  Problem,
  Screen,
  Text,
  WhenLoaded,
} from "../../ui";
import { styles } from "../doctor/parts";

import type { ScreenProps } from "../../features/types";

type Which = { kind: ConnectKind; id: string };

/** One after the other, what came from elsewhere, until nothing waits any more. */
export function RecordToCheckScreen({ route }: ScreenProps<Which>) {
  const go = useGo();
  const [which, setWhich] = useState<Which>(route.params);
  /** What was done with the one before. */
  const [said, setSaid] = useState<string | null>(null);
  return (
    // Nothing of one record may be there for the next.
    <One
      key={which.id}
      {...which}
      said={said}
      onDone={(done, next) => {
        if (next) {
          setSaid(t("en", done));
          return setWhich(next);
        }
        sayNext(t("en", "connect.one.allDone"));
        go.back();
      }}
    />
  );
}

type Done = (done: CopyKey, next: Which | null) => void;

/** What we understood beside what the other system sent, and whether it is right. */
function One({ kind, id, said, onDone }: Which & { said: string | null; onDone: Done }) {
  const loaded = useLoad(
    async () => {
      try {
        return await api.getRecordToCheck(kind, id);
      } catch (err) {
        if (isNotFound(err)) return "gone";
        throw err;
      }
    },
    t("en", "connect.one.loadFailed"),
  );
  const opened = loaded.data === "gone" ? null : loaded.data;
  const isHidden = opened !== null && isSensitive(opened.record);
  // The next one comes by itself, so a sensitive one is covered until they ask for it.
  const { isShown, show } = useShown(isHidden);
  const { day } = useDates();
  if (opened && !isShown) {
    return (
      <Screen head="own" said={said ?? undefined} resetOn="covered">
        <Cover
          title={label(kind, "sensitive")}
          about="phone.records.hidden"
          addedOn={day(opened.record.createdAt)}
          onShow={show}
        />
      </Screen>
    );
  }
  return (
    <Screen
      // Never the name of a sensitive one: others can see the header.
      title={opened && !isHidden ? nameOf(kind, opened.record) : undefined}
      kind={kind}
      intro={opened?.system ? t("en", "connect.check.from", { name: opened.system }) : undefined}
      said={said ?? undefined}
      resetOn={opened ? "one" : "loading"}
      parts
    >
      <WhenLoaded of={loaded}>
        {(data) =>
          data === "gone" ? (
            <Gone />
          ) : (
            <>
              <Compared opened={data} />
              <Answer opened={data} reload={loaded.refresh} onDone={onDone} />
            </>
          )
        }
      </WhenLoaded>
    </Screen>
  );
}

function Gone() {
  const go = useGo();
  return (
    <Empty kind="done" text={t("en", "connect.check.gone")}>
      <Button look="second" label={t("en", "connect.check.back")} onPress={go.back} />
    </Empty>
  );
}

function Compared({ opened }: { opened: OpenedToCheck }) {
  const { kind, record, lines, isOwnerMissing, isWithdrawn } = opened;
  const { locale } = useDates();
  const marks = marksOf(kind, record, { onItsPage: true });
  const isAnyDoubtful = lines.some(({ isDoubtful }) => isDoubtful);
  return (
    <>
      {isWithdrawn || isOwnerMissing || record.changedByUser ? (
        <Note>
          {isWithdrawn ? <Text strong>{t("en", "connect.one.withdrawn")}</Text> : null}
          {isOwnerMissing ? <Text strong>{t("en", "connect.one.noOwner")}</Text> : null}
          {record.changedByUser ? <Text>{t("en", "connect.one.changedHere")}</Text> : null}
        </Note>
      ) : null}
      <Part title={t("en", "connect.one.understood")}>
        <View style={styles.near}>
          <Text strong>{nameOf(kind, record)}</Text>
          {marks.length > 0 ? <Text emphasis="secondary">{inOneLine(marks)}</Text> : null}
        </View>
        <Facts>
          {rowsOf(kind, record, locale).map((row) => (
            <Fact
              key={row.label}
              name={t("en", row.label)}
              value={row.value ?? t("en", "record.emptyNow")}
            />
          ))}
        </Facts>
      </Part>
      {lines.length > 0 ? (
        <Part title={t("en", "connect.one.original")}>
          <Text emphasis="secondary">
            {t("en", isAnyDoubtful ? "connect.one.originalAbout" : "connect.one.originalPlain")}
          </Text>
          {lines.map((line, at) => (
            // The same name can come twice, and the list never changes its order.
            <Sent key={`${at}:${line.label}`} {...line} />
          ))}
        </Part>
      ) : null}
    </>
  );
}

/** In their own words. What we weren't sure of says so, and has an edge that nobody overlooks. */
function Sent({ label: name, texts, isDoubtful }: OpenedToCheck["lines"][number]) {
  return (
    <View style={[styles.near, isDoubtful && own.doubt]}>
      <Text variant="bodySmall" emphasis="secondary">
        {name}
      </Text>
      {isDoubtful ? <Text strong>{t("en", "connect.one.doubt")}</Text> : null}
      {texts.map((text, at) => (
        <Text key={`${at}:${text}`}>{text}</Text>
      ))}
      {texts.length === 0 ? <Text>{t("en", "connect.one.nothingReadable")}</Text> : null}
    </View>
  );
}

function Answer({
  opened: { kind, record, next, isWithdrawn },
  reload,
  onDone,
}: {
  opened: OpenedToCheck;
  reload: () => Promise<void>;
  onDone: Done;
}) {
  const go = useGo();
  // What they look at now. After it has changed, they have to read it first.
  const isSettled = useSettled(`${record.id} ${record.updatedAt}`);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    if (problem) AccessibilityInfo.announceForAccessibility(problem);
  }, [problem]);

  async function onYes() {
    if (!isSettled) return undefined;
    setBusy(true);
    setProblem(null);
    try {
      await api.confirmRecord(kind, record.id, record.updatedAt);
    } catch (err) {
      const isOther =
        (await changedSince(err)) !== null || (await connectProblem(err)) === "withdrawn";
      // Then it shows the new one, or that it is gone. Without an answer it may be done already.
      if (isOther || isNotFound(err) || mayHaveWorked(err)) await reload();
      setProblem(
        isOther ? t("en", "connect.one.changed") : whyFailed(err, t("en", "connect.one.failed")),
      );
      return setBusy(false);
    }
    return onDone("connect.one.done", next);
  }

  const calls = callsFor(kind);
  return (
    <Part title={t("en", "connect.one.title")}>
      <View style={styles.part} pointerEvents={isSettled ? "auto" : "none"}>
        {problem ? (
          <IntoView key={problem}>
            <Problem text={problem} />
          </IntoView>
        ) : null}
        {isWithdrawn ? null : (
          <Button label={t("en", "connect.one.yes")} busy={busy} onPress={() => void onYes()} />
        )}
        <Button
          look="second"
          label={t("en", "connect.one.change")}
          disabled={busy}
          onPress={() => go.to(recordRoutes(kind).edit, { kind, id: record.id })}
        />
        <Removal
          words={{ open: "connect.one.remove" }}
          disabled={busy}
          remove={() => calls.remove(record.id)}
          look={() => calls.get(record.id)}
          onGone={() => onDone("connect.one.removed", next)}
        />
      </View>
    </Part>
  );
}

const own = StyleSheet.create({
  doubt: { borderLeftWidth: 4, borderLeftColor: colors.act, paddingLeft: 12 },
});
