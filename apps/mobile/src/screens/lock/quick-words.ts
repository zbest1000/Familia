import { t } from "@familia/copy";
import { useEffect, useState } from "react";
import { AppState } from "react-native";

import { canQuick, type QuickName } from "../../lib/lock/quick";
import { ICONS } from "../../ui/Icon";

/** What the phone has for the quick way, or null. Undefined while nobody knows. Also after they changed it. */
export function useQuickName(): QuickName | null | undefined {
  const [name, setName] = useState<QuickName | null | undefined>();
  useEffect(() => {
    let isHere = true;
    const look = () =>
      void canQuick().then((found) => {
        if (isHere) setName(found);
      });
    look();
    const front = AppState.addEventListener("change", (state) => {
      if (state === "active") look();
    });
    return () => {
      isHere = false;
      front.remove();
    };
  }, []);
  return name;
}

/** Android has both, and doesn't say which. */
export const iconOfQuick = (name: QuickName): string =>
  name === "faceId" ? ICONS.face : ICONS.finger;
export const wordsOfQuick = (name: QuickName): string => t("en", `phone.lock.use.${name}`);
