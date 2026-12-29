import { t } from "@familia/copy";
import { Text } from "@familia/ui-mobile";
import { useSyncExternalStore } from "react";

import { notice } from "../lib/notice";

import { Button } from "./Button";
import { Sheet } from "./Sheet";

/** Shows what `notice.show` says, over whatever is there. Once, around all of the app. */
export function Notices() {
  const now = useSyncExternalStore(notice.subscribe, notice.now);
  if (!now) return null;
  return (
    <Sheet
      isOpen
      isNotice
      title={now.title}
      onClose={notice.close}
      foot={<Button label={t("en", "phone.ui.close")} onPress={notice.close} />}
    >
      {now.text ? <Text>{now.text}</Text> : null}
    </Sheet>
  );
}
