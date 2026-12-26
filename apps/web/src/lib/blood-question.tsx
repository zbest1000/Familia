import { t } from "@familia/copy";
import { Text } from "@familia/ui-web";

/** "" until someone chooses. */
export type BloodAnswer = "" | "yes" | "no" | "notSaid";

/** What to save: nothing, unless they said yes or no. */
export const saidByBlood = (answer: BloodAnswer): boolean | undefined =>
  answer === "yes" ? true : answer === "no" ? false : undefined;

/** Optional, and never shown to the other person: it can reveal an adoption or a donor. */
export function BloodQuestion({
  value,
  onChange,
}: {
  value: BloodAnswer;
  onChange: (answer: BloodAnswer) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor="blood" className="text-sm font-medium">
        {t("en", "family.blood")}
      </label>
      <select
        id="blood"
        aria-describedby="blood-hint"
        value={value}
        onChange={(e) => onChange(e.target.value as BloodAnswer)}
        className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm"
      >
        <option value="">{t("en", "family.invite.choose")}</option>
        {(["yes", "no", "notSaid"] as const).map((answer) => (
          <option key={answer} value={answer}>
            {t("en", `family.blood.${answer}`)}
          </option>
        ))}
      </select>
      <Text id="blood-hint" emphasis="secondary" className="text-xs">
        {t("en", "family.blood.hint")}
      </Text>
    </div>
  );
}
