import { t } from "@familia/copy";
import { accountProblem, isNotFound, type ProposedFamily } from "@familia/sdk";
import { useState } from "react";

import { api } from "../../lib/api";
import { fullName, Told, whyNoFamily, whyOf } from "../../lib/family/family";
import { Button, Buttons, Card, Heading, Text } from "../../ui";
import { AskFirst } from "../me/parts";

import { Block } from "./AboutPerson";
import { ACCEPT, Agree, styles, type Word } from "./parts";

const FAILED = t("en", "family.proposed.failed");

/** Two people whom an invite connected. Both must agree before they are a family. */
export function Proposed({
  family,
  onDone,
}: {
  family: ProposedFamily;
  onDone: (said: Omit<Word, "count">) => Promise<void>;
}) {
  const { id, iAgreed, firstName: name } = family;
  const [agrees, setAgrees] = useState(false);
  const [isMissing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const isOpen = async (err: unknown) => (await accountProblem(err)) === "already_open";

  async function onAgree() {
    if (!agrees) return setMissing(true);
    setBusy(true);
    try {
      const { state } = await api.agreeToFamily(id, ACCEPT);
      const done = state === "open" ? "family.proposed.opened" : "family.proposed.waiting";
      await onDone({ done: t("en", done, { name }) });
    } catch (err) {
      if (await isOpen(err)) await onDone({ done: t("en", "family.proposed.opened", { name }) });
      else if (isNotFound(err)) await onDone({ problem: t("en", "family.proposed.gone") });
      else await onDone({ problem: await whyNoFamily(err, FAILED) });
    }
    setBusy(false);
  }

  async function onDecline() {
    try {
      await api.declineProposedFamily(id);
    } catch (err) {
      const isGone = isNotFound(err);
      if (await isOpen(err)) {
        return onDone({ problem: t("en", "family.proposed.openedFirst", { name }) });
      }
      if (isGone) return onDone({ problem: t("en", "family.proposed.gone") });
      throw new Told(await whyNoFamily(err, FAILED));
    }
    return onDone({ done: t("en", "family.proposed.declined") });
  }

  return (
    <Card style={styles.part}>
      <Heading>{fullName(family)}</Heading>
      <Text>{t("en", "family.proposed.name", { name: family.name })}</Text>
      {iAgreed ? (
        <Text>{t("en", "family.proposed.waiting", { name })}</Text>
      ) : (
        <Agree
          name={`agrees-${id}`}
          isOn={agrees}
          onChange={(isOn) => {
            setAgrees(isOn);
            setMissing(false);
          }}
          isMissing={isMissing}
          disabled={busy}
        />
      )}
      <Buttons>
        {iAgreed ? null : (
          <Button
            look="second"
            label={t("en", "family.proposed.agree")}
            accessibilityLabel={`${t("en", "family.proposed.agree")}: ${fullName(family)}`}
            busy={busy}
            onPress={() => void onAgree()}
          />
        )}
        <AskFirst
          open={t("en", "family.proposed.decline")}
          label={`${t("en", "family.proposed.decline")}: ${fullName(family)}`}
          opener="quiet"
          title={t("en", "family.proposed.declineTitle", { name })}
          text={t("en", "family.proposed.declineDoes", { name })}
          yes={t("en", "family.proposed.decline")}
          no={t("en", "action.cancel")}
          why={whyOf(FAILED)}
          onYes={onDecline}
        />
        {/* Here too: until they are a family, no other page has a way to this person. */}
        <Block
          person={family}
          label={t("en", "block.openFor", { name: fullName(family) })}
          onBlocked={(done) => onDone({ done })}
        />
      </Buttons>
    </Card>
  );
}
