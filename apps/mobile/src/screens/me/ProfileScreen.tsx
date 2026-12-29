import { t, type CopyKey } from "@familia/copy";
import {
  ageOn,
  canBeSeen,
  hasHiddenCharacters,
  isBirthDate,
  partsOfDate,
  TEXT_LIMITS,
  todayHere,
  toPartialDate,
  usualUnits,
  type CountryCode,
  type DateParts,
} from "@familia/domain";
import { accountProblem } from "@familia/sdk";
import { Text } from "@familia/ui-mobile";
import { useEffect, useState } from "react";

import { askAgain } from "../../lib/account";
import { api } from "../../lib/api";
import { useDates } from "../../lib/me/dates";
import { whyWrongText } from "../../lib/me/fields";
import { changedIn } from "../../lib/me/versions";
import { useMe } from "../../lib/signed-in";
import { useForm } from "../../lib/use-form";
import { whyNotSurelySaved } from "../../lib/why-failed";
import {
  Button,
  DateField,
  ManyChoices,
  OneChoice,
  SaveButton,
  Screen,
  TextField,
  wholeDay,
} from "../../ui";

import { CountryField, Part, Said } from "./parts";

import type { AccountChanges } from "@familia/sdk";

type Ready = ReturnType<typeof useMe>;
type Sex = NonNullable<Ready["sexAtBirth"]>;

/** As the fields have them. An empty text is no answer. */
export type ProfileValues = {
  firstName: string;
  lastName: string;
  dateOfBirth: DateParts;
  country: CountryCode;
  preferredUnits: Ready["preferredUnits"];
  sexAtBirth: Sex | null;
  genderIdentity: string;
  /** They would rather not say. Then there is no text. */
  genderDeclined: boolean;
};

const SEXES: [Sex, CopyKey][] = [
  ["female", "profile.sexAtBirth.female"],
  ["male", "profile.sexAtBirth.male"],
  ["intersex", "profile.sexAtBirth.intersex"],
  ["unknown", "profile.sexAtBirth.unknown"],
  ["prefer_not_to_say", "profile.ratherNotSay"],
];

export const profileValuesOf = (me: Ready): ProfileValues => ({
  firstName: me.firstName,
  lastName: me.lastName ?? "",
  dateOfBirth: partsOfDate({ value: me.dateOfBirth.slice(0, 10), precision: "day" }),
  country: me.country,
  preferredUnits: me.preferredUnits,
  sexAtBirth: me.sexAtBirth ?? null,
  genderIdentity: me.genderIdentity ?? "",
  genderDeclined: me.genderDeclined,
});

const dayOf = (parts: DateParts): string | null => {
  const day = wholeDay(parts);
  return day && isBirthDate(day, todayHere()) ? day : null;
};

/** What the API gets: only what is different. Null takes an answer back. */
export function profileToSend(changed: Partial<ProfileValues>): AccountChanges {
  const { firstName, lastName, dateOfBirth, genderIdentity, ...rest } = changed;
  const orNull = (text: string) => (canBeSeen(text) ? text.trim() : null);
  const day = dateOfBirth && toPartialDate(dateOfBirth)?.value;
  return {
    ...rest,
    ...(firstName !== undefined && { firstName: firstName.trim() }),
    ...(lastName !== undefined && { lastName: orNull(lastName) }),
    ...(day && { dateOfBirth: day }),
    ...(genderIdentity !== undefined && { genderIdentity: orNull(genderIdentity) }),
  };
}

type Wrong = { field: keyof ProfileValues; message: string };

function whyWrongName(
  field: "firstName" | "lastName",
  { [field]: text }: ProfileValues,
  changed: Partial<ProfileValues>,
): Wrong | null {
  const label = t("en", `signup.${field}`);
  const long = whyWrongText(label, text, TEXT_LIMITS.personName);
  if (long) return { field, message: long };
  // One from before the rule can stay as it is.
  const isHidden = field in changed && hasHiddenCharacters(text.trim());
  return isHidden ? { field, message: t("en", "name.hidden") } : null;
}

export function checkProfile(changed: Partial<ProfileValues>, stored: ProfileValues) {
  const values = { ...stored, ...changed };
  if (Object.keys(changedIn(values, stored)).length === 0) {
    return { field: null, message: t("en", "profile.nothingChanged") };
  }
  if (!canBeSeen(values.firstName)) {
    return { field: "firstName" as const, message: t("en", "signup.noName") };
  }
  const name =
    whyWrongName("firstName", values, changed) ?? whyWrongName("lastName", values, changed);
  if (name) return name;
  if (!dayOf(values.dateOfBirth)) {
    const { year, month, day } = values.dateOfBirth;
    const key = year && month && day ? "signup.birthDateWrong" : "signup.noBirthDate";
    return { field: "dateOfBirth" as const, message: t("en", key) };
  }
  const gender = whyWrongText(
    t("en", "profile.gender"),
    values.genderIdentity,
    TEXT_LIMITS.genderIdentity,
  );
  return gender ? { field: "genderIdentity" as const, message: gender } : null;
}

export function ProfileScreen() {
  const me = useMe();
  const dates = useDates();
  const stored = profileValuesOf(me);
  const [said, setSaid] = useState<string | null>(null);
  // Only what they changed, so that a draft never brings back something older.
  const form = useForm<Partial<ProfileValues>>({
    name: "profile",
    start: {},
    check: (changed) => checkProfile(changed, stored),
    save: async (changed) => {
      await api.changeAccount(profileToSend(changedIn({ ...stored, ...changed }, stored)));
      // The other screens show the name and use the country and the units.
      await askAgain();
    },
    onSaved: () => setSaid(t("en", "state.saved")),
    explain: async (err) =>
      (await accountProblem(err)) === "adults_only"
        ? t("en", "profile.adultsOnly")
        : whyNotSurelySaved(err, {
            failed: t("en", "profile.failed"),
            unsure: t("en", "profile.unsure"),
          }),
  });
  const { busy } = form;
  const values = { ...stored, ...form.values };
  const day = dayOf(values.dateOfBirth);
  const isTyping = Object.keys(form.values).length > 0;
  useEffect(() => {
    if (isTyping) setSaid(null);
  }, [isTyping]);

  /** With the units that are usual there, unless they chose others here. */
  function setCountry(country: CountryCode) {
    const usual = (code: CountryCode) =>
      code === stored.country ? stored.preferredUnits : usualUnits(code);
    const isUsual = values.preferredUnits === usual(values.country);
    form.set({ country, ...(isUsual && { preferredUnits: usual(country) }) });
  }

  return (
    <Screen>
      <TextField
        label={t("en", "signup.firstName")}
        value={values.firstName}
        onChange={(firstName) => form.set({ firstName })}
        problem={form.problemOf("firstName")}
        disabled={busy}
        autoComplete="given-name"
        autoCapitalize="words"
      />
      <TextField
        label={`${t("en", "signup.lastName")} ${t("en", "signup.optional")}`}
        value={values.lastName}
        onChange={(lastName) => form.set({ lastName })}
        problem={form.problemOf("lastName")}
        disabled={busy}
        autoComplete="family-name"
        autoCapitalize="words"
      />
      <DateField
        label={t("en", "signup.birthDate")}
        value={values.dateOfBirth}
        onChange={(dateOfBirth) => form.set({ dateOfBirth })}
        problem={form.problemOf("dateOfBirth")}
        needsDay
        disabled={busy}
      />
      {day ? (
        <Text variant="bodySmall">
          {t("en", "details.dateAndAge", { date: dates.date(day), age: ageOn(day, todayHere()) })}
        </Text>
      ) : null}
      <CountryField
        label={t("en", "details.country")}
        hint="details.countryHint"
        value={values.country}
        onChange={setCountry}
        disabled={busy}
      />
      <OneChoice
        label={t("en", "profile.units")}
        hint={t("en", "profile.unitsHint")}
        needed
        choices={(["imperial", "metric"] as const).map((value) => ({
          value,
          label: t("en", `profile.units.${value}`),
        }))}
        value={values.preferredUnits}
        onChange={(preferredUnits) => preferredUnits && form.set({ preferredUnits })}
        disabled={busy}
      />
      <Part title={t("en", "profile.optionalTitle")}>
        <Text variant="bodySmall">{t("en", "profile.optionalUse")}</Text>
        <OneChoice
          label={t("en", "profile.sexAtBirth")}
          choices={SEXES.map(([value, label]) => ({ value, label: t("en", label) }))}
          value={values.sexAtBirth}
          onChange={(sex) => form.set({ sexAtBirth: sex ?? null })}
          disabled={busy}
        />
        <TextField
          label={t("en", "profile.gender")}
          hint={t("en", "profile.genderHint")}
          value={values.genderIdentity}
          onChange={(genderIdentity) =>
            form.set({ genderIdentity, ...(genderIdentity && { genderDeclined: false }) })
          }
          problem={form.problemOf("genderIdentity")}
          disabled={busy}
        />
        <ManyChoices
          label={t("en", "profile.gender")}
          hidesLabel
          choices={[{ value: "declined", label: t("en", "profile.ratherNotSayGender") }]}
          values={values.genderDeclined ? ["declined"] : []}
          onChange={(on) =>
            form.set({
              genderDeclined: on.length > 0,
              ...(on.length > 0 && { genderIdentity: "" }),
            })
          }
          disabled={busy}
        />
      </Part>
      <Said text={said} />
      <SaveButton form={form} label={t("en", "action.save")} />
      {isTyping ? (
        <Button
          look="quiet"
          label={t("en", "form.discard")}
          disabled={busy}
          onPress={form.discard}
        />
      ) : null}
    </Screen>
  );
}
