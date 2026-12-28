import { t } from "@familia/copy";
import { Text } from "@familia/ui-web";

import { SECOND_BUTTON } from "@/lib/buttons";
import { InShort } from "@/lib/check-ins/in-short";
import { Settled } from "@/lib/settled";

import type { CheckIn } from "@familia/domain";

/** Asks which one to keep, when what is saved says something else than what they entered. */
export function WhichOne({
  question,
  saved,
  busy,
  onMine,
  onSaved,
}: {
  question: string;
  saved: CheckIn;
  busy: boolean;
  onMine: () => void;
  onSaved: () => void;
}) {
  return (
    <Settled className="rounded-2xl border border-ink-300 p-4">
      <Text role="alert" data-focus tabIndex={-1} className="outline-none">
        {question}
      </Text>
      <p className="mt-3 [overflow-wrap:anywhere]">
        <span className="block font-medium">{t("en", "journal.edit.changed.there")}</span>
        <InShort saved={saved} />
      </p>
      {saved.freeText?.trim() ? (
        <p className="mt-1 whitespace-pre-wrap text-ink-600 [overflow-wrap:anywhere]">
          {saved.freeText}
        </p>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" disabled={busy} onClick={onMine} className={SECOND_BUTTON}>
          {t("en", "journal.edit.changed.mine")}
        </button>
        <button type="button" disabled={busy} onClick={onSaved} className={SECOND_BUTTON}>
          {t("en", "journal.edit.changed.theirs")}
        </button>
      </div>
    </Settled>
  );
}
