"use client";

import { t } from "@familia/copy";
import { Heading, Text } from "@familia/ui-web";

import { SECOND_BUTTON } from "@/lib/buttons";
import { deviceCopy, removeDeviceCopy } from "@/lib/emergency/device";

export const hasCopyToLeave = () => deviceCopy() !== null;

/** What signing out asks on a device that has a copy of the emergency card. */
export function LeaveCopy({ busy, onSignOut }: { busy: boolean; onSignOut: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3">
      <Heading level={2} data-focus tabIndex={-1} className="!text-base outline-none">
        {t("en", "emergency.signOut.title")}
      </Heading>
      <Text className="text-sm">{t("en", "emergency.signOut.about")}</Text>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            removeDeviceCopy();
            onSignOut();
          }}
          className={SECOND_BUTTON}
        >
          {t("en", "emergency.signOut.remove")}
        </button>
        <button type="button" disabled={busy} onClick={onSignOut} className={SECOND_BUTTON}>
          {t("en", "emergency.signOut.keep")}
        </button>
      </div>
    </div>
  );
}
