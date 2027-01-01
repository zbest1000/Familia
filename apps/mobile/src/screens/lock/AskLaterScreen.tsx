import { t } from "@familia/copy";

import { setGrace } from "../../lib/lock/lock";
import { useGo } from "../../navigation/go";

import { AskPin } from "./AskPin";
import { ForgotPin } from "./ForgotPin";

import type { Grace } from "../../lib/lock/away";

/** A longer time until the app asks again makes the lock weaker, so that needs the PIN. */
export function AskLaterScreen({ route }: { route: { params: { grace: Grace } } }) {
  const go = useGo();
  return (
    <AskPin
      isInPages
      title={t("en", "phone.lock.title")}
      check={(pin) => setGrace(route.params.grace, pin).catch(() => ({ is: "refused" as const }))}
      onAnswer={({ is }) => {
        if (is === "right") go.back();
        return is === "refused" ? t("en", "phone.lock.me.failed") : undefined;
      }}
      ways={<ForgotPin isInPages />}
    />
  );
}
