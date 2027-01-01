import { t } from "@familia/copy";

import { Button, ICONS } from "../../ui";
import { useKeptCard, useOpenCard } from "../me/KeptCard";

import type { ReactNode } from "react";

/** How high it is, with the room to the next one. */
export const CARD_HIGH = 56;

/**
 * Help comes before everything else, on each page that stands in front of the app. Without a copy there is
 * nothing, also no word about it.
 */
export function useCardButton(): ReactNode {
  const copy = useKeptCard();
  const { open } = useOpenCard();
  if (!copy) return null;
  return (
    <Button
      look="second"
      compact
      icon={ICONS.emergency}
      label={t("en", "phone.home.emergency")}
      onPress={() => open(copy)}
      style={{ alignSelf: "center" }}
    />
  );
}
