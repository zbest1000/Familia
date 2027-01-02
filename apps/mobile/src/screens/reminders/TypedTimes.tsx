import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { View } from "react-native";

import { keepTime } from "../../lib/one-line";
import { saysTheSame, timeToShow, typedClock } from "../../lib/reminders/form";
import { clockInWords } from "../../lib/reminders/words";
import { useLocale } from "../../lib/signed-in";
import { Button, TextField } from "../../ui";

/**
 * A typed time. It says how it was understood, as 8:00 is not in the evening, unless that is what
 * they typed. Then the example stays there, so that nothing moves.
 */
export function TypedTime({
  value,
  problem,
  ...field
}: {
  /** As in `check` of the form. */
  name?: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  problem: string | null;
  disabled: boolean;
}) {
  const locale = useLocale();
  const known = typedClock(value);
  const time = known && clockInWords(locale, known);
  const said =
    time && !saysTheSame(value, time) ? t("en", "reminders.phone.time.said", { time }) : null;
  return (
    <TextField
      {...field}
      value={value}
      hint={said ?? t("en", "phone.care.time.hint", { time: keepTime(timeToShow(locale)) })}
      problem={problem}
      autoCapitalize="characters"
      autoComplete="off"
      autoCorrect={false}
      maxLength={12}
    />
  );
}

/** Several times of a day. The first one that is wrong has the name "times", and the page goes there. */
export function TypedTimes({
  times,
  now,
  onChange,
  most,
  problem,
  disabled,
}: {
  times: string[];
  /** The newest ones: two fields can report before the page is drawn again. */
  now: () => string[];
  onChange: (times: string[]) => void;
  most: number;
  problem: string | null;
  disabled: boolean;
}) {
  const wrongAt = times.findIndex((time) => typedClock(time) === null);
  return (
    <>
      {times.map((time, at) => (
        <View key={at} style={{ gap: space.s1 }}>
          <TypedTime
            {...(at === Math.max(wrongAt, 0) && { name: "times" })}
            label={
              times.length > 1
                ? t("en", "reminders.form.time", { number: at + 1 })
                : t("en", "phone.care.time")
            }
            value={time}
            onChange={(value) => onChange(now().map((one, i) => (i === at ? value : one)))}
            problem={typedClock(time) === null ? problem : null}
            disabled={disabled}
          />
          {times.length > 1 ? (
            <Button
              look="quiet"
              label={t("en", "reminders.form.removeTime")}
              accessibilityLabel={t("en", "reminders.form.removeTime.label", { number: at + 1 })}
              disabled={disabled}
              onPress={() => onChange(now().filter((_, i) => i !== at))}
            />
          ) : null}
        </View>
      ))}
      {times.length < most ? (
        <Button
          look="quiet"
          label={t("en", "reminders.form.addTime")}
          disabled={disabled}
          onPress={() => onChange([...now(), ""])}
        />
      ) : null}
    </>
  );
}
