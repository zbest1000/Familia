import { t } from "@familia/copy";
import { toDial, type SharedContents, type SharedKind, type SharedRecords } from "@familia/domain";
import { cardInWords, kindInWords, recordsInWords, type Shown } from "@familia/records";
import { isNotFound } from "@familia/sdk";
import { useRef, useState } from "react";
import { View } from "react-native";

import { callNumber } from "../../../lib/me/call";
import { useDates } from "../../../lib/me/dates";
import { inOneLine } from "../../../lib/one-line";
import { useWhenHidden } from "../../../lib/use-when-hidden";
import {
  Fold,
  Heading,
  ICONS,
  Loading,
  LoadFailed,
  RoundButton,
  Row,
  Rows,
  Text,
} from "../../../ui";
import { styles } from "../parts";

import { KIND_OF } from "./words";

type Opened = SharedContents | "loading" | "gone" | "failed";

/**
 * Records that someone shares, one closed part for each kind. **Each is asked for only when it is
 * opened**: whoever shares it can find out who looked at what, and when. So it is never asked for
 * by coming back, by unlocking the app or with another one, and nothing of it stays once it is closed
 * or the page isn't in front.
 */
export function SharedKinds({
  kinds,
  load,
  gone,
  canCall = false,
}: {
  kinds: SharedKind[];
  load: (kind: SharedKind) => Promise<SharedContents>;
  /** What to say if the kind is not shared, or not any more. */
  gone: string;
  /** The contacts on an emergency card can be called. Not in a preview of their own card. */
  canCall?: boolean;
}) {
  const [opened, setOpened] = useState<ReadonlyMap<SharedKind, Opened>>(new Map());
  /** An answer only counts for the last time that its kind was opened. */
  const asked = useRef(new Map<SharedKind, number>());

  const put = (kind: SharedKind, what: Opened | undefined) =>
    setOpened((last) => {
      const next = new Map(last);
      if (what) next.set(kind, what);
      else next.delete(kind);
      return next;
    });
  const count = (kind: SharedKind) => {
    const mine = (asked.current.get(kind) ?? 0) + 1;
    asked.current.set(kind, mine);
    return mine;
  };
  function close(kind: SharedKind) {
    count(kind);
    put(kind, undefined);
  }
  useWhenHidden(() => kinds.forEach(close));

  async function open(kind: SharedKind) {
    const mine = count(kind);
    put(kind, "loading");
    const answer = await load(kind).catch((err: unknown) =>
      isNotFound(err) ? ("gone" as const) : ("failed" as const),
    );
    if (asked.current.get(kind) === mine) put(kind, answer);
  }

  return (
    <View style={styles.part}>
      {kinds.map((kind) => {
        const what = opened.get(kind);
        const name = kindInWords(kind);
        return (
          <Fold
            key={kind}
            // eslint-disable-next-line security/detect-object-injection -- one of our own names
            kind={KIND_OF[kind]}
            title={name}
            accessibilityLabel={t("en", what ? "shared.hideKind" : "shared.showKind", {
              kind: name,
            })}
            isOpen={what !== undefined}
            onOpen={(isOpen) => (isOpen ? void open(kind) : close(kind))}
          >
            {what === undefined ? null : what === "loading" ? (
              <Loading bare />
            ) : what === "gone" ? (
              <Text>{gone}</Text>
            ) : what === "failed" ? (
              <LoadFailed message={t("en", "shared.loadFailed")} onRetry={() => void open(kind)} />
            ) : (
              <Contents contents={what} canCall={canCall} />
            )}
          </Fold>
        );
      })}
    </View>
  );
}

const Nothing = () => <Text>{t("en", "shared.empty")}</Text>;

function Contents({ contents, canCall }: { contents: SharedContents; canCall: boolean }) {
  const { locale, moment } = useDates();
  if (contents.kind === "emergency_card") {
    const [card] = contents.records;
    return card ? <Card card={card} canCall={canCall} /> : <Nothing />;
  }
  const records = recordsInWords(contents, { locale, moment });
  if (records.length === 0) return <Nothing />;
  return (
    <>
      <Records records={records} />
      {contents.more ? (
        <Text variant="bodySmall" emphasis="secondary">
          {t("en", "shared.more", { count: records.length })}
        </Text>
      ) : null}
    </>
  );
}

const Records = ({ records }: { records: Shown[] }) => (
  <Rows>
    {records.map(({ name, tag, details, marks }, at) => (
      // They come without an ID, and nothing here can be pressed or changes its place. Each line is
      // whole: where a reaction or a dose would be cut, nobody could open it to read the rest.
      <Row
        key={at}
        title={name}
        tag={tag ? { text: tag, look: "severe" } : undefined}
        note={[inOneLine(details), inOneLine(marks)].filter(Boolean)}
      />
    ))}
  </Rows>
);

function Card({ card, canCall }: { card: SharedRecords["emergency_card"]; canCall: boolean }) {
  const contacts = t("en", "shared.contacts");
  const parts = cardInWords(card);
  if (parts.length === 0) return <Nothing />;
  return parts.map(({ title, items }) => (
    <View key={title} style={styles.part}>
      <Heading level={3}>{title}</Heading>
      {title === contacts ? (
        <Rows>
          {card.contacts.map(({ name, relation, phone }, at) => (
            <Row
              key={at}
              title={name}
              note={inOneLine([relation, phone])}
              beside={
                canCall && toDial(phone) ? (
                  <RoundButton
                    icon={ICONS.phone}
                    role="link"
                    label={t("en", "phone.help.call", { name, phone })}
                    onPress={() => void callNumber(toDial(phone))}
                  />
                ) : undefined
              }
            />
          ))}
        </Rows>
      ) : (
        <Records records={items} />
      )}
    </View>
  ));
}
