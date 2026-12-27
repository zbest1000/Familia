"use client";

import { t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";

import { MAIN_BUTTON, SECOND_BUTTON } from "@/lib/buttons";
import { Settled } from "@/lib/settled";

/**
 * In place of the button that saves a new record, if the form was saved before and says
 * something else now. Only the person knows if it is a correction or another record. Neither
 * button submits the form, so that Enter in a field doesn't choose for them.
 */
export function SavedAlready({
  busy,
  onChange,
  onAnother,
}: {
  busy: boolean;
  onChange: () => void;
  onAnother: () => void;
}) {
  return (
    <Card>
      <Settled>
        <Heading level={2} data-focus tabIndex={-1} className="!text-xl outline-none">
          {t("en", "form.savedAlready.title")}
        </Heading>
        <Text className="mt-2">{t("en", "form.savedAlready")}</Text>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={onChange}
            className={MAIN_BUTTON.replace("mt-2 ", "")}
          >
            {t("en", "form.savedAlready.change")}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onAnother}
            className={`${SECOND_BUTTON} bg-white`}
          >
            {t("en", "form.savedAlready.another")}
          </button>
        </div>
      </Settled>
    </Card>
  );
}
