import { t } from "@familia/copy";

import { scoresInWords, symptomInWords } from "@/lib/check-ins/answers";

import type { CheckIn } from "@familia/domain";

/** The answers in a few words. What a note says is on the page of the check-in only. */
export function InShort({ saved }: { saved: CheckIn }) {
  const lines = [
    scoresInWords(saved).join(" · "),
    saved.symptoms.map(symptomInWords).join(" · "),
    saved.freeText?.trim() ? t("en", "journal.hasNote") : "",
  ].filter(Boolean);
  return lines.map((line) => (
    <span key={line} className="block text-ink-600">
      {line}
    </span>
  ));
}
