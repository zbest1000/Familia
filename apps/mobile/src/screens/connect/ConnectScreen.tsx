import { t } from "@familia/copy";
import { knownInWords } from "@familia/domain";
import { importLines, missingLines } from "@familia/records";
import {
  connectProblem,
  isNotFound,
  isTeen,
  mayHaveWorked,
  type ConnectImport,
  type HealthConnection,
  type HealthConnections,
} from "@familia/sdk";
import { useState } from "react";
import { AccessibilityInfo, View } from "react-native";

import { api } from "../../lib/api";
import { useDates } from "../../lib/me/dates";
import { useMe } from "../../lib/signed-in";
import { useHere } from "../../lib/use-here";
import { useSettled } from "../../lib/use-settled";
import { openWebsite } from "../../lib/website";
import { whyFailed, whyNotSurelySaved } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import {
  Button,
  Card,
  Empty,
  Heading,
  IntoView,
  Note,
  Part,
  Problem,
  Row,
  Rows,
  Screen,
  Text,
  useLoad,
  WhenLoaded,
} from "../../ui";
import { styles } from "../doctor/parts";
import { WordHere, type Word } from "../family/parts";
import { AskFirst } from "../me/parts";

/** Only there: the other system sends people back to an address of the website. */
const startThere = () => void openWebsite("/records/connect");

/** The systems that are connected, those that can be, and what waits to be checked. */
export function ConnectScreen() {
  // It asks again when they come back from the website.
  const loaded = useLoad(() => api.listConnections(), t("en", "connect.loadFailed"));
  const [word, setWord] = useState<Word | null>(null);
  return (
    <Screen refresh={loaded.refresh} parts>
      <WordHere word={word} />
      <WhenLoaded of={loaded}>
        {(all) => (
          <Connections
            all={all}
            refresh={loaded.refresh}
            onDisconnected={async () => {
              setWord((last) => ({
                done: t("en", "connect.disconnected"),
                count: (last?.count ?? 0) + 1,
              }));
              await loaded.refresh();
            }}
          />
        )}
      </WhenLoaded>
    </Screen>
  );
}

function Connections({
  all: { systems, connections, toCheck },
  refresh,
  onDisconnected,
}: {
  all: HealthConnections;
  refresh: () => Promise<void>;
  onDisconnected: () => Promise<void>;
}) {
  const taken = new Set(connections.map(({ system }) => system));
  const open = systems.filter(({ id }) => !taken.has(id));
  if (systems.length === 0 && connections.length === 0) {
    return (
      <>
        {toCheck > 0 ? <ToCheck count={toCheck} /> : null}
        <Nothing />
      </>
    );
  }
  return (
    <>
      {toCheck > 0 ? <ToCheck count={toCheck} /> : null}
      <View style={styles.part}>
        <Text>{t("en", "connect.intro")}</Text>
        <Text emphasis="secondary">{t("en", "connect.kinds")}</Text>
      </View>
      {connections.length > 0 ? (
        <Part title={t("en", "connect.yours")}>
          {connections.map((connection, at) => (
            <One
              key={connection.id}
              connection={connection}
              // A page has one dark button: what waits to be checked comes before all else.
              isFirst={toCheck === 0 && at === 0}
              refresh={refresh}
              onDisconnected={onDisconnected}
            />
          ))}
        </Part>
      ) : null}
      {open.length > 0 ? (
        <Part title={t("en", "connect.available")}>
          <Text>{t("en", "phone.connect.start")}</Text>
          <Rows>
            {open.map(({ id, name }) => (
              <Row
                key={id}
                title={name}
                opensWebsite
                accessibilityLabel={`${t("en", "connect.startLabel", { name })}, ${t("en", "phone.onWebsite")}`}
                onPress={startThere}
              />
            ))}
          </Rows>
        </Part>
      ) : null}
    </>
  );
}

function ToCheck({ count }: { count: number }) {
  const go = useGo();
  return (
    <Note>
      <Text strong>
        {count === 1
          ? t("en", "connect.check.count.one")
          : t("en", "connect.check.count.many", { count })}
      </Text>
      <Button
        label={t("en", count === 1 ? "connect.check.goOne" : "connect.check.go")}
        onPress={() => go.to("RecordsToCheck")}
      />
    </Note>
  );
}

function Nothing() {
  const go = useGo();
  const teen = isTeen(useMe());
  return (
    <Empty kind="connect" text={t("en", teen ? "teen.connect.off" : "connect.none")}>
      {teen ? null : <Text emphasis="secondary">{t("en", "connect.none.about")}</Text>}
      <Button look="second" label={t("en", "connect.none.add")} onPress={() => go.to("Add")} />
    </Empty>
  );
}

/** One connection: whose records they are, bringing them in, and ending it. */
function One({
  connection,
  isFirst,
  refresh,
  onDisconnected,
}: {
  connection: HealthConnection;
  isFirst: boolean;
  refresh: () => Promise<void>;
  onDisconnected: () => Promise<void>;
}) {
  const { id, lastImportAt, isPersonConfirmed, isOtherBirthDate, missing } = connection;
  const name = connection.name ?? t("en", "connect.unknownSystem");
  const { day } = useDates();
  const [busy, setBusy] = useState(false);
  const [hasEnded, setEnded] = useState(false);
  const [result, setResult] = useState<ConnectImport | null>(null);
  const [problem, setProblem] = useState<{ text: string; isUnsure: boolean } | null>(null);
  const isHere = useHere();

  async function why(err: unknown): Promise<string> {
    switch (await connectProblem(err)) {
      case "import_running":
        return t("en", "connect.importRunning");
      case "system_unreachable":
        return t("en", "connect.importUnreachable", { name });
      case "other_birth_date":
        return t("en", "connect.person.otherBirthDate");
      default:
        return whyNotSurelySaved(err, {
          failed: t("en", "connect.importFailed"),
          unsure: t("en", "connect.importUnsure"),
        });
    }
  }

  async function onImport() {
    setBusy(true);
    setProblem(null);
    setResult(null);
    AccessibilityInfo.announceForAccessibility(t("en", "connect.importing"));
    try {
      const came = await api.importRecords(id);
      setResult(came);
      AccessibilityInfo.announceForAccessibility(importLines(came).join(" "));
    } catch (err) {
      const is = await connectProblem(err);
      if (is === "sign_in_again") setEnded(true);
      else {
        const text = await why(err);
        setProblem({ text, isUnsure: is === null && mayHaveWorked(err) });
        AccessibilityInfo.announceForAccessibility(text);
      }
    }
    // Also after an error: some may have come in, or the connection may be gone.
    if (isHere()) await refresh();
    setBusy(false);
  }

  const look = isFirst ? "main" : "second";
  return (
    <Card style={styles.part}>
      <View style={styles.near}>
        <Heading level={3}>{name}</Heading>
        {lastImportAt ? (
          <Text variant="bodySmall" emphasis="secondary">
            {t("en", "connect.lastImport", { date: day(lastImportAt) })}
          </Text>
        ) : null}
      </View>
      {missing && !result ? (
        <Lines title={t("en", "connect.missing.title")} lines={missingLines(missing)} />
      ) : null}
      {connection.name === null ? (
        <Text>{t("en", "connect.unknownSystem.about")}</Text>
      ) : isOtherBirthDate ? (
        <Text>{t("en", "connect.person.otherBirthDate")}</Text>
      ) : !isPersonConfirmed ? (
        <WhoseRecords connection={connection} name={name} look={look} onYes={refresh} />
      ) : connection.mustSignInAgain || hasEnded ? (
        <>
          <Text>{t("en", "connect.ended")}</Text>
          <Text emphasis="secondary">{t("en", "phone.connect.start")}</Text>
          <Button
            look="second"
            role="link"
            label={t("en", "connect.startAgain")}
            accessibilityHint={t("en", "phone.onWebsite.hint")}
            onPress={startThere}
          />
        </>
      ) : (
        <>
          <Button
            look={look}
            label={t("en", lastImportAt ? "connect.importAgain" : "connect.import")}
            busy={busy}
            onPress={() => void onImport()}
          />
          {busy ? <Text>{t("en", "connect.importing")}</Text> : null}
        </>
      )}
      <Problem text={problem?.text ?? null} isUnsure={problem?.isUnsure ?? false} />
      {result ? (
        <IntoView>
          <Lines title={t("en", "connect.result.title")} lines={importLines(result)} />
        </IntoView>
      ) : null}
      <AskFirst
        opener="quiet"
        open={t("en", "connect.disconnect")}
        label={t("en", "connect.disconnectLabel", { name })}
        title={t("en", "connect.disconnect.title", { name })}
        text={t("en", "connect.disconnect.about")}
        yes={t("en", "connect.disconnect")}
        no={t("en", "connect.disconnect.no")}
        why={(err) =>
          whyNotSurelySaved(err, {
            failed: t("en", "connect.disconnect.failed"),
            unsure: t("en", "privacy.withdraw.unsure"),
          })
        }
        onYes={async () => {
          await api.disconnect(id).catch((err: unknown) => {
            // Gone already is what they wanted.
            if (!isNotFound(err)) throw err;
          });
          await onDisconnected();
        }}
      />
    </Card>
  );
}

const Lines = ({ title, lines }: { title: string; lines: string[] }) => (
  <Note>
    <Text strong>{title}</Text>
    {lines.map((line) => (
      <Text key={line}>{line}</Text>
    ))}
  </Note>
);

/** Someone who looks after a child or a parent can have picked that person's records there. */
function WhoseRecords({
  connection: { id, patient },
  name,
  look,
  onYes,
}: {
  connection: HealthConnection;
  name: string;
  look: "main" | "second";
  onYes: () => Promise<void>;
}) {
  const { locale } = useDates();
  const isSettled = useSettled(id);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function onPress() {
    if (!isSettled) return;
    setBusy(true);
    setProblem(null);
    try {
      await api.confirmConnectionPerson(id);
      await onYes();
    } catch (err) {
      const isOther = (await connectProblem(err)) === "other_birth_date";
      const text = isOther
        ? t("en", "connect.person.otherBirthDate")
        : whyFailed(err, t("en", "connect.person.failed"));
      setProblem(text);
      AccessibilityInfo.announceForAccessibility(text);
    }
    setBusy(false);
  }

  return (
    <View style={styles.part} pointerEvents={isSettled ? "auto" : "none"}>
      <Text strong>{t("en", "connect.person.title")}</Text>
      <Text>{t("en", "connect.person.about", { name })}</Text>
      <View style={styles.near}>
        <Text strong>{patient?.name ?? t("en", "connect.person.noName")}</Text>
        {patient?.birthDate ? (
          <Text>
            {t("en", "connect.person.birthDate", {
              date: knownInWords(locale, patient.birthDate),
            })}
          </Text>
        ) : null}
      </View>
      <Text emphasis="secondary">{t("en", "connect.person.why")}</Text>
      <Problem text={problem} />
      <Button
        look={look}
        label={t("en", "connect.person.yes")}
        busy={busy}
        onPress={() => void onPress()}
      />
    </View>
  );
}
