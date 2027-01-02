import { t, type CopyKey } from "@familia/copy";
import { inOneList, kindInWords } from "@familia/records";
import { isNotFound, type MyTeen } from "@familia/sdk";
import { useRef, useState } from "react";
import { View } from "react-native";

import { api } from "../../lib/api";
import { ageInWords, fullName } from "../../lib/family/family";
import { useDates } from "../../lib/me/dates";
import { useMe } from "../../lib/signed-in";
import { useWhenHidden } from "../../lib/use-when-hidden";
import { whyFailed, whyNotSurelySaved } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import { Button, Card, Heading, IntoView, Problem, Said, Text } from "../../ui";
import { styles } from "../family/parts";
import { CardView } from "../me/CardView";
import { AskFirst } from "../me/parts";

import type { EmergencyView } from "@familia/domain";

/** A teen whose account I confirmed: all that I can see of them, and how to end it. */
export function TeenCard({ teen, onEnded }: { teen: MyTeen; onEnded: () => Promise<void> }) {
  const { familyEnabled } = useMe();
  const { day } = useDates();
  const name = fullName(teen);
  return (
    <Card style={styles.part}>
      <View style={styles.near}>
        <Heading level={3}>{name}</Heading>
        <Text emphasis="secondary">{ageInWords(teen.age)}</Text>
      </View>
      <Text>
        {t("en", "teen.mine.teen.since", {
          date: day(teen.confirmedAt),
          relationship: t("en", `teen.relationship.${teen.relationship}` as CopyKey),
        })}
      </Text>
      <Text>{t("en", "teen.mine.teen.sees")}</Text>
      {familyEnabled ? <SharedBy teen={teen} /> : null}
      <CardOf id={teen.id} name={name} onGone={onEnded} />
      <AskFirst
        opener="quiet"
        open={t("en", "teen.mine.end")}
        label={t("en", "teen.mine.end.of", { name })}
        title={t("en", "teen.mine.end.title", { name })}
        yes={t("en", "teen.mine.end")}
        no={t("en", "teen.mine.end.keep")}
        why={(err) =>
          whyNotSurelySaved(err, {
            failed: t("en", "teen.mine.end.failed"),
            unsure: t("en", "privacy.withdraw.unsure"),
          })
        }
        onYes={async () => {
          try {
            await api.stopBeingGuardian(teen.id);
          } catch (err) {
            // It had ended already, as on another device.
            if (!isNotFound(err)) throw err;
          }
          await onEnded();
        }}
      >
        <Text>{t("en", "teen.mine.end.does")}</Text>
        <Text>{t("en", "teen.mine.end.again")}</Text>
      </AskFirst>
    </Card>
  );
}

/** Only which kinds. The records are on the page for what others share, as for any relative. */
function SharedBy({ teen: { id, firstName: name, shares } }: { teen: MyTeen }) {
  const go = useGo();
  if (shares.length === 0) return <Text>{t("en", "shared.from.nothing", { name })}</Text>;
  return (
    <>
      <Text>{t("en", "teen.mine.teen.shares", { kinds: inOneList(shares.map(kindInWords)) })}</Text>
      <Button
        look="quiet"
        label={t("en", "shared.from", { name })}
        onPress={() => go.to("SharedFrom", { userId: id })}
      />
    </>
  );
}

type Shown =
  | { is: "closed"; said?: string; problem?: string }
  | { is: "opening" }
  | { is: "open"; card: EmergencyView };

/**
 * The emergency card of the teen. It is **only asked for when they press the button**, because the teen
 * can see that it was opened. It is only here: never kept, in a widget or on a watch, and gone as soon as
 * this page isn't in front. Then they have to press again.
 */
function CardOf({ id, name, onGone }: { id: string; name: string; onGone: () => Promise<void> }) {
  const [now, setNow] = useState<Shown>({ is: "closed" });
  /** An answer only counts for the last press, and not once they have left. */
  const asked = useRef(0);
  function close() {
    asked.current++;
    setNow({ is: "closed" });
  }
  useWhenHidden(close);

  async function open() {
    const mine = ++asked.current;
    setNow({ is: "opening" });
    let next: Shown;
    try {
      const { card } = await api.teenEmergencyCard(id);
      next = card ? { is: "open", card } : { is: "closed", said: t("en", "teen.mine.card.none") };
    } catch (err) {
      if (mine !== asked.current) return undefined;
      if (isNotFound(err)) return onGone();
      next = { is: "closed", problem: whyFailed(err, t("en", "teen.mine.card.failed")) };
    }
    if (mine === asked.current) setNow(next);
    return undefined;
  }

  if (now.is === "open") {
    return (
      <IntoView>
        <View style={styles.part}>
          <CardView card={now.card} />
          <Text variant="bodySmall" emphasis="secondary">
            {t("en", "phone.teen.card.closes")}
          </Text>
          <Button look="second" label={t("en", "teen.mine.card.close")} onPress={close} />
        </View>
      </IntoView>
    );
  }
  const { said = null, problem = null } = now.is === "closed" ? now : {};
  return (
    <View style={styles.part}>
      <View style={styles.near}>
        <Text strong>{t("en", "emergency.title")}</Text>
        <Text emphasis="secondary">{t("en", "teen.mine.card.logged")}</Text>
      </View>
      <Said text={said} />
      <Problem text={problem} isUnsure />
      <Button
        look="second"
        label={t("en", "teen.mine.card")}
        accessibilityLabel={t("en", "teen.mine.card.of", { name })}
        busy={now.is === "opening"}
        onPress={() => void open()}
      />
    </View>
  );
}
