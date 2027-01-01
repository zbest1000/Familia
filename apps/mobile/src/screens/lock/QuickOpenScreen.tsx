import { t } from "@familia/copy";

import { turnQuick } from "../../lib/lock/lock";
import { useGo } from "../../navigation/go";

import { AskPin } from "./AskPin";
import { ForgotPin } from "./ForgotPin";

/** Turns the quick way on: first the PIN, and then the phone asks for the face or the finger. */
export function QuickOpenScreen() {
  const go = useGo();
  return (
    <AskPin
      isInPages
      title={t("en", "phone.lock.title")}
      check={(pin) => turnQuick(true, pin)}
      onAnswer={({ is }) => {
        if (is === "right") go.back();
        return is === "refused" ? t("en", "phone.lock.offer.failed") : undefined;
      }}
      ways={<ForgotPin isInPages />}
    />
  );
}
