import { t } from "@familia/copy";
import { useRef, useState } from "react";

import { changePin, confirmPin } from "../../lib/lock/lock";
import { sayNext } from "../../lib/say-next";
import { useGo } from "../../navigation/go";

import { AskPin, useWhenLeft } from "./AskPin";
import { ChoosePin } from "./ChoosePin";
import { ForgotPin } from "./ForgotPin";

/** The PIN that they have, a new one, and the new one once more. */
export function ChangePinScreen() {
  const go = useGo();
  /** Goes with this page. `changePin` checks it once more. */
  const old = useRef("");
  const [isKnown, setKnown] = useState(false);
  const isKeeping = useRef(false);
  // Or whoever has the phone next could choose a new one.
  useWhenLeft(() => {
    if (isKeeping.current) return;
    old.current = "";
    setKnown(false);
  });

  if (!isKnown) {
    return (
      <AskPin
        isInPages
        title={t("en", "phone.lock.change.old")}
        check={confirmPin}
        onAnswer={({ is }, pin) => {
          if (is !== "right") return;
          old.current = pin;
          setKnown(true);
        }}
        ways={<ForgotPin isInPages />}
      />
    );
  }
  return (
    <ChoosePin
      isInPages
      title={t("en", "phone.lock.change.new")}
      refuses={(pin) => (pin === old.current ? t("en", "phone.lock.change.same") : null)}
      keep={async (pin) => {
        isKeeping.current = true;
        const { is } = await changePin(old.current, pin).finally(() => (isKeeping.current = false));
        if (is !== "right") throw new Error("the PIN is still the old one");
        sayNext(t("en", "phone.lock.change.done"));
        go.back();
      }}
    />
  );
}
