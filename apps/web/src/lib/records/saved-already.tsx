"use client";

import { t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";

import { MAIN_BUTTON, SECOND_BUTTON } from "@/lib/buttons";
import { Settled } from "@/lib/settled";

import type { CopyKey } from "@familia/copy";
import type { ReactNode } from "react";

const FIRST = MAIN_BUTTON.replace("mt-2 ", "");
const OTHER = `${SECOND_BUTTON} bg-white`;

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
    <Question title="form.savedAlready.title" about="form.savedAlready">
      <button type="button" disabled={busy} onClick={onChange} className={FIRST}>
        {t("en", "form.savedAlready.change")}
      </button>
      <button type="button" disabled={busy} onClick={onAnother} className={OTHER}>
        {t("en", "form.savedAlready.another")}
      </button>
    </Question>
  );
}

/** After "Change that one", if its own form has changes that aren't saved. */
export function EarlierChanges({
  busy,
  onGo,
  onUseThese,
  onBack,
}: {
  busy: boolean;
  onGo: () => void;
  onUseThese: () => void;
  onBack: () => void;
}) {
  return (
    <Question title="form.twoDrafts.title" about="form.twoDrafts">
      <button type="button" disabled={busy} onClick={onGo} className={FIRST}>
        {t("en", "form.twoDrafts.earlier")}
      </button>
      <button type="button" disabled={busy} onClick={onUseThese} className={OTHER}>
        {t("en", "form.twoDrafts.here")}
      </button>
      <button type="button" disabled={busy} onClick={onBack} className={OTHER}>
        {t("en", "action.back")}
      </button>
    </Question>
  );
}

function Question({
  title,
  about,
  children,
}: {
  title: CopyKey;
  about: CopyKey;
  children: ReactNode;
}) {
  return (
    <Card>
      <Settled>
        <Heading level={2} data-focus tabIndex={-1} className="!text-xl outline-none">
          {t("en", title)}
        </Heading>
        <Text className="mt-2">{t("en", about)}</Text>
        <div className="mt-4 flex flex-wrap items-center gap-3">{children}</div>
      </Settled>
    </Card>
  );
}
