import {
  LEGAL,
  t,
  WITHDRAWING,
  WITHDRAWING_ENDS_FAMILIES,
  WITHDRAWING_NAME_AND_AGE,
  type ConsentKind,
} from "@familia/copy";
import { useEffect, useState } from "react";

import { askAgain, askAnew } from "../../lib/account";
import { api } from "../../lib/api";
import { useDates } from "../../lib/me/dates";
import { notice } from "../../lib/notice";
import { usePerson } from "../../lib/signed-in";
import { useGo } from "../../navigation/go";
import { Part, Row, Rows, Screen, Text } from "../../ui";
import { SupportLink } from "../Support";

import { AskFirst } from "./parts";

const KINDS = ["terms", "health_data", "family_name_age"] as const satisfies ConsentKind[];

/** The texts that they agreed to, each with how it ends. */
export function PrivacyScreen() {
  const { consents } = usePerson();
  const { day, date } = useDates();
  const go = useGo();
  const mayEndProposed = useMayEndProposed();
  // The last one that counts.
  const agreed = KINDS.flatMap(
    (kind) => consents.filter((one) => one.kind === kind && !one.withdrawnAt).at(-1) ?? [],
  );
  const isInFamilies = agreed.some(({ kind }) => kind === "family_name_age");
  const proposed = mayEndProposed ? t("en", "privacy.withdraw.proposed") : null;
  return (
    <Screen intro={t("en", "phone.acct.privacy")} parts>
      {agreed.map(({ kind, acceptedAt, version }) => {
        // eslint-disable-next-line security/detect-object-injection -- one of three names
        const { title } = LEGAL[kind];
        return (
          <Part key={kind} title={title}>
            <Text>{t("en", "privacy.agreed", { date: day(acceptedAt) })}</Text>
            <Rows>
              <Row
                title={t("en", "phone.agree.read", { title })}
                // A version is the day of its text, with "-2" at the end for a second one.
                note={t("en", "phone.acct.privacy.textOf", { date: date(version) })}
                onPress={() => go.to("AgreedText", { kind, version })}
              />
            </Rows>
            {kind === "terms" ? (
              <>
                <Text variant="bodySmall" emphasis="secondary">
                  {t("en", "privacy.terms.end")}
                </Text>
                <SupportLink />
              </>
            ) : null}
            {kind === "health_data" ? (
              <Withdraw
                title={title}
                does={[WITHDRAWING, isInFamilies && WITHDRAWING_ENDS_FAMILIES, proposed]}
                onYes={async () => {
                  await api.withdrawHealthData();
                  // Every health page closes, with what it had loaded, whatever the answer is.
                  askAnew();
                }}
              />
            ) : null}
            {kind === "family_name_age" ? (
              <Withdraw
                title={title}
                does={[WITHDRAWING_NAME_AND_AGE, proposed]}
                onYes={async () => {
                  await api.withdrawNameAndAge();
                  notice.show(t("en", "privacy.leftFamilies"));
                  await askAgain();
                }}
              />
            ) : null}
          </Part>
        );
      })}
    </Screen>
  );
}

/** Asks first, in the words of the website: all that ends with it. */
const Withdraw = ({
  title,
  does,
  onYes,
}: {
  title: string;
  does: (string | false | null)[];
  onYes: () => Promise<void>;
}) => (
  <AskFirst
    opener="quiet"
    open={t("en", "privacy.withdraw")}
    label={t("en", "phone.agree.withdraw", { title })}
    title={t("en", "privacy.withdraw.title")}
    text={does.filter(Boolean).join("\n\n")}
    yes={t("en", "privacy.withdraw.yes")}
    no={t("en", "privacy.withdraw.no")}
    why={() => t("en", "privacy.withdraw.unsure")}
    onYes={onYes}
  />
);

/**
 * Whether a family with someone from an old invite may still wait for an answer. Withdrawing ends
 * it for the other person too. False only if there is none for sure.
 */
function useMayEndProposed(): boolean {
  const { familyEnabled, accountState } = usePerson();
  // The API answers this only then. A teen who waits for a guardian can be here too.
  const canAsk = familyEnabled && accountState === "ready";
  const [mayEnd, setMayEnd] = useState(familyEnabled);
  useEffect(() => {
    if (!canAsk) return undefined;
    let isHere = true;
    api.proposedFamilies().then(
      (proposed) => isHere && setMayEnd(proposed.length > 0),
      () => null,
    );
    return () => {
      isHere = false;
    };
  }, [canAsk]);
  return mayEnd;
}
