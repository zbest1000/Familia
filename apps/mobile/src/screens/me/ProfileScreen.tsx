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
import { space } from "@familia/tokens";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { askAgain } from "../../lib/account";
import { api } from "../../lib/api";
import { countryName } from "../../lib/me/countries";
import { useDates } from "../../lib/me/dates";
import { whyWrongText } from "../../lib/me/fields";
import { changedIn } from "../../lib/me/versions";
import { useMe } from "../../lib/signed-in";
import { whyNotSurelySaved } from "../../lib/why-failed";
import {
  Button,
  Checkbox,
  DateField,
  Fact,
  Facts,
  Foot,
  OneChoice,
  Part,
  SaveFoot,
  Screen,
  Text,
  TextField,
  useBack,
  useForm,
  useKeyboard,
  wholeDay,
  type Form,
} from "../../ui";

import { CountryField } from "./parts";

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
  const stored = profileValuesOf(me);
  const [isOpen, setOpen] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [isSearching, setSearching] = useState(false);
  const isTyping = useKeyboard();
  const close = () => {
    setOpen(false);
    setSearching(false);
  };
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
    onSaved: () => {
      close();
      setSaid(t("en", "state.saved"));
    },
    explain: async (err) =>
      (await accountProblem(err)) === "adults_only"
        ? t("en", "profile.adultsOnly")
        : whyNotSurelySaved(err, {
            failed: t("en", "profile.failed"),
            unsure: t("en", "profile.unsure"),
          }),
  });
  // What they typed before they looked at another page is there again.
  const isForm = isOpen || form.isChanged;

  // Back closes the form, as Cancel does. With something typed it leaves the
  // page: that is still there when they come back, and nothing is thrown away without asking.
  useBack(() => {
    if (!isForm || form.isChanged) return false;
    form.discard();
    close();
    return true;
  }, isForm && !form.isChanged);

  if (!isForm) {
    return (
      <Screen
        resetOn="facts"
        said={said ?? undefined}
        action={
          <Button
            look="second"
            compact
            label={t("en", "phone.acct.profile.change")}
            accessibilityLabel={t("en", "phone.acct.profile.changeAll")}
            onPress={() => {
              setSaid(null);
              setOpen(true);
            }}
          />
        }
      >
        <Known me={me} />
      </Screen>
    );
  }
  return (
    <Screen
      title={t("en", "phone.acct.profile.changeAll")}
      head="compact"
      resetOn="form"
      // On a small phone not one country would have room between the field and "Save". Without the
      // keyboard both have room, so nobody who changes something else looks for "Save" in vain.
      foot={isSearching && isTyping ? undefined : <Save form={form} />}
    >
      <Fields {...{ form, stored, isSearching, setSearching }} />
      <Button
        look="quiet"
        label={t("en", form.isChanged ? "form.discard" : "action.cancel")}
        disabled={form.busy}
        onPress={() => {
          form.discard();
          close();
        }}
      />
    </Screen>
  );
}

/** What is saved now. What they never said is there too, so that they know they can. */
function Known({ me }: { me: Ready }) {
  const dates = useDates();
  const day = me.dateOfBirth.slice(0, 10);
  const none = t("en", "profile.notAnswered");
  const sex = SEXES.find(([value]) => value === me.sexAtBirth)?.[1];
  const declined = me.genderDeclined ? t("en", "profile.ratherNotSay") : null;
  return (
    <View style={styles.known}>
      <Facts>
        <Fact name={t("en", "signup.firstName")} value={me.firstName} />
        <Fact name={t("en", "signup.lastName")} value={me.lastName} />
        <Fact name={t("en", "phone.signin.email")} value={me.email} />
        <Fact
          name={t("en", "signup.birthDate")}
          value={dates.date(day)}
          about={t("en", "phone.acct.profile.age", { age: ageOn(day, todayHere()) })}
        />
        <Fact name={t("en", "details.country")} value={countryName(me.country)} />
        <Fact
          name={t("en", "profile.units")}
          value={t("en", `profile.units.${me.preferredUnits}`)}
        />
      </Facts>
      <Part title={t("en", "profile.optionalTitle")}>
        <Facts>
          <Fact name={t("en", "profile.sexAtBirth")} value={sex ? t("en", sex) : none} />
          <Fact name={t("en", "profile.gender")} value={declined ?? me.genderIdentity ?? none} />
        </Facts>
      </Part>
    </View>
  );
}

type ProfileForm = Form<Partial<ProfileValues>>;

function Save({ form }: { form: ProfileForm }) {
  const label = t("en", "action.save");
  if (form.problem !== t("en", "profile.nothingChanged"))
    return <SaveFoot form={form} label={label} />;
  // Nothing went wrong, so it is not in red.
  return (
    <Foot>
      <Text variant="bodySmall" emphasis="secondary">
        {form.problem}
      </Text>
      <Button label={label} busy={form.busy} onPress={() => void form.submit()} />
    </Foot>
  );
}

function Fields({
  form,
  stored,
  isSearching,
  setSearching,
}: {
  form: ProfileForm;
  stored: ProfileValues;
  /** They look for another country now. */
  isSearching: boolean;
  setSearching: (isSearching: boolean) => void;
}) {
  const { busy } = form;
  const values = { ...stored, ...form.values };
  const day = dayOf(values.dateOfBirth);

  /** With the units that are usual there, unless they chose others here. */
  function setCountry(country: CountryCode) {
    const usual = (code: CountryCode) =>
      code === stored.country ? stored.preferredUnits : usualUnits(code);
    const isUsual = values.preferredUnits === usual(values.country);
    form.set({ country, ...(isUsual && { preferredUnits: usual(country) }) });
  }

  return (
    <>
      <TextField
        name="firstName"
        next="lastName"
        label={t("en", "signup.firstName")}
        value={values.firstName}
        onChange={(firstName) => form.set({ firstName })}
        problem={form.problemOf("firstName")}
        disabled={busy}
        autoComplete="given-name"
        autoCapitalize="words"
      />
      <TextField
        name="lastName"
        label={`${t("en", "signup.lastName")} ${t("en", "signup.optional")}`}
        value={values.lastName}
        onChange={(lastName) => form.set({ lastName })}
        problem={form.problemOf("lastName")}
        disabled={busy}
        autoComplete="family-name"
        autoCapitalize="words"
      />
      <View style={styles.near}>
        <DateField
          name="dateOfBirth"
          label={t("en", "signup.birthDate")}
          value={values.dateOfBirth}
          onChange={(dateOfBirth) => form.set({ dateOfBirth })}
          problem={form.problemOf("dateOfBirth")}
          needsDay
          disabled={busy}
        />
        {day ? (
          <Text variant="bodySmall" emphasis="secondary">
            {t("en", "phone.acct.profile.age", { age: ageOn(day, todayHere()) })}
          </Text>
        ) : null}
      </View>
      {isSearching ? (
        // Without a value it is open. The way back is here, so that the page knows when it ends.
        <View style={styles.search}>
          <CountryField
            label={t("en", "details.country")}
            value={null}
            onChange={(country) => {
              setCountry(country);
              setSearching(false);
            }}
            startsInField
            disabled={busy}
          />
          <Button
            look="quiet"
            label={t("en", "phone.ui.keep", { name: countryName(values.country) })}
            onPress={() => setSearching(false)}
          />
        </View>
      ) : (
        <CountryField
          label={t("en", "details.country")}
          hint="details.countryHint"
          value={values.country}
          onChange={setCountry}
          onSearch={() => {
            form.moveOn();
            setSearching(true);
          }}
          disabled={busy}
        />
      )}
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
        <View style={styles.questions}>
          <Text variant="bodySmall" emphasis="secondary">
            {t("en", "profile.optionalUse")}
          </Text>
          <OneChoice
            label={t("en", "profile.sexAtBirth")}
            choices={SEXES.map(([value, label]) => ({ value, label: t("en", label) }))}
            value={values.sexAtBirth}
            onChange={(sex) => form.set({ sexAtBirth: sex ?? null })}
            disabled={busy}
          />
          <View style={styles.near}>
            <TextField
              name="genderIdentity"
              label={t("en", "profile.gender")}
              hint={t("en", "profile.genderHint")}
              value={values.genderIdentity}
              onChange={(genderIdentity) =>
                form.set({ genderIdentity, ...(genderIdentity && { genderDeclined: false }) })
              }
              problem={form.problemOf("genderIdentity")}
              disabled={busy}
            />
            <Checkbox
              label={t("en", "profile.ratherNotSayGender")}
              isOn={values.genderDeclined}
              onChange={(genderDeclined) =>
                form.set({ genderDeclined, ...(genderDeclined && { genderIdentity: "" }) })
              }
              disabled={busy}
            />
          </View>
        </View>
      </Part>
    </>
  );
}

const styles = StyleSheet.create({
  known: { gap: space.s7 },
  near: { gap: space.s2 },
  search: { gap: space.s3 },
  questions: { gap: space.s6 },
});
