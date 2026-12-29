"use client";

import { type CopyKey, t } from "@familia/copy";
import {
  ageOn,
  canBeSeen,
  isBirthDate,
  type SexAtBirth,
  TEXT_LIMITS,
  usualUnits,
} from "@familia/domain";
import { type AccountChanges, accountProblem, isTeen, type Me } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { type FormEvent, useMemo, useState } from "react";
import { flushSync } from "react-dom";

import { api } from "@/lib/api";
import { MAIN_BUTTON } from "@/lib/buttons";
import { countries, dateInWords, today } from "@/lib/details-form";
import { useDraft } from "@/lib/drafts";
import {
  Field,
  type FieldProblem,
  findHalfFilled,
  findProblem,
  goToProblem,
  Labelled,
} from "@/lib/field";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { useSaving } from "@/lib/saving";
import { useSession } from "@/lib/session";
import { SupportLink } from "@/lib/support";
import { whyNotSurelySaved } from "@/lib/why-failed";

import type { CountryCode } from "@familia/domain";
import type { z } from "zod";

type Ready = Extract<Me, { accountState: "ready" }>;
type Sex = z.infer<typeof SexAtBirth>;

/** As the fields have them. An empty text is no answer. */
type Form = {
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  country: CountryCode;
  preferredUnits: Ready["preferredUnits"];
  sexAtBirth: Sex | "";
  genderIdentity: string;
  /** They would rather not say. Then there is no text. */
  genderDeclined: boolean;
};

const NO_CHANGES: Partial<Form> = {};

const SEXES: [Sex, CopyKey][] = [
  ["female", "profile.sexAtBirth.female"],
  ["male", "profile.sexAtBirth.male"],
  ["intersex", "profile.sexAtBirth.intersex"],
  ["unknown", "profile.sexAtBirth.unknown"],
  ["prefer_not_to_say", "profile.ratherNotSay"],
];

/** What the API says about a date of birth that it doesn't take. */
const WRONG_DATE = {
  adults_only: "profile.adultsOnly",
  too_young: "profile.tooYoung",
  birth_date_locked: "profile.birthDateLocked",
} as const satisfies Record<string, CopyKey>;

const formOf = (user: Ready): Form => ({
  firstName: user.firstName,
  lastName: user.lastName ?? "",
  dateOfBirth: user.dateOfBirth.slice(0, 10),
  country: user.country,
  preferredUnits: user.preferredUnits,
  sexAtBirth: user.sexAtBirth ?? "",
  genderIdentity: user.genderIdentity ?? "",
  genderDeclined: user.genderDeclined,
});

/** What the API gets of a form, or of a part of it. Null takes an answer back. */
function toSend({ firstName, lastName, sexAtBirth, genderIdentity, ...rest }: Partial<Form>) {
  const orNull = (text: string) => (canBeSeen(text) ? text.trim() : null);
  const changes: AccountChanges = { ...rest };
  if (firstName !== undefined) changes.firstName = firstName.trim();
  if (lastName !== undefined) changes.lastName = orNull(lastName);
  if (sexAtBirth !== undefined) changes.sexAtBirth = sexAtBirth || null;
  if (genderIdentity !== undefined) changes.genderIdentity = orNull(genderIdentity);
  return changes;
}

export default function ProfilePage() {
  const { user } = useSession();
  return user.accountState === "ready" ? <Profile user={user} /> : null;
}

function Profile({ user }: { user: Ready }) {
  const { refresh } = useSession();
  const stored = formOf(user);
  const [changed, setChanged, forget] = useDraft("profile", NO_CHANGES);
  const form = { ...stored, ...changed };
  const { busy, begin, end, isHere, tell } = useSaving("profile");
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Why the date of birth can't be this one, with the way to support. */
  const [birthDate, setBirthDate] = useState<CopyKey | null>(null);
  const [said, setSaid] = useState<CopyKey | null>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();
  const all = useMemo(countries, []);

  const possible = isBirthDate(form.dateOfBirth, today());

  /** Keeps only what is different from what we have. */
  function set(some: Partial<Form>) {
    const all = Object.entries({ ...changed, ...some });
    setChanged(
      Object.fromEntries(all.filter(([field, value]) => value !== stored[field as keyof Form])),
    );
    forgetMessages();
  }

  function forgetMessages() {
    setProblem(null);
    setError(null);
    setBirthDate(null);
    setSaid(null);
  }

  /** With the units that are usual there, unless they chose others here. */
  function setCountry(country: CountryCode) {
    const byCountry =
      form.country === stored.country ? stored.preferredUnits : usualUnits(form.country);
    if (form.preferredUnits !== byCountry) return set({ country });
    const units = country === stored.country ? stored.preferredUnits : usualUnits(country);
    set({ country, preferredUnits: units });
  }

  function check(area: HTMLFormElement): FieldProblem | null {
    const names = findProblem([
      {
        id: "firstName",
        label: t("en", "signup.firstName"),
        value: form.firstName,
        limit: TEXT_LIMITS.personName,
        needed: t("en", "signup.noName"),
        // One from before the rule can stay as it is.
        isName: changed.firstName !== undefined,
      },
      {
        id: "lastName",
        label: t("en", "signup.lastName"),
        value: form.lastName,
        limit: TEXT_LIMITS.personName,
        isName: changed.lastName !== undefined,
      },
    ]);
    if (names) return names;
    const half = findHalfFilled(area);
    if (half) return half;
    if (!form.dateOfBirth) return { id: "dob", message: t("en", "signup.noBirthDate") };
    if (!possible) return { id: "dob", message: t("en", "signup.birthDateWrong") };
    return findProblem([
      {
        id: "gender",
        label: t("en", "profile.gender"),
        value: form.genderIdentity,
        limit: TEXT_LIMITS.genderIdentity,
      },
    ]);
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const found = check(e.currentTarget);
    flushSync(() => {
      forgetMessages();
      setProblem(found);
    });
    if (found) return goToProblem(found);
    if (Object.keys(changed).length === 0) {
      setSaid("profile.nothingChanged");
      return refocus();
    }
    const opener = document.activeElement;
    if (!begin()) return;
    const wasOnline = navigator.onLine;
    try {
      await api.changeAccount(toSend(changed));
    } catch (err) {
      const problem = await accountProblem(err);
      const wrongDate =
        problem && problem in WRONG_DATE ? WRONG_DATE[problem as keyof typeof WRONG_DATE] : null;
      const why = (failed: CopyKey, unsure: CopyKey) =>
        whyNotSurelySaved(err, { wasOnline, failed: t("en", failed), unsure: t("en", unsure) });
      if (!isHere()) {
        tell({
          failed: true,
          text: wrongDate ? t("en", wrongDate) : why("left.profile.failed", "left.profile.unsure"),
          page: { href: "/me/profile", name: t("en", "left.profile.page") },
        });
      } else if (wrongDate) setBirthDate(wrongDate);
      else setError(why("profile.failed", "profile.unsure"));
      end(false);
      return refocus(opener);
    }
    await refresh();
    forget();
    if (isHere()) setSaid("state.saved");
    else tell({ text: t("en", "left.profile.saved") });
    end(true);
    refocus();
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <Heading level={1}>{t("en", "profile.title")}</Heading>
      {/* noValidate: the browser would say what is missing in its own words. */}
      <form noValidate onSubmit={(e) => void onSubmit(e)} className="mt-6 flex flex-col gap-4">
        {/* Not while it saves: what is saved is always what is on the page. */}
        <fieldset disabled={busy} className="flex min-w-0 flex-col gap-4">
          <Card className="flex flex-col gap-4">
            <Field
              id="firstName"
              label={t("en", "signup.firstName")}
              required
              autoComplete="given-name"
              value={form.firstName}
              onChange={(firstName) => set({ firstName })}
              problem={problem}
            />
            <Field
              id="lastName"
              label={
                <>
                  {t("en", "signup.lastName")}{" "}
                  <span className="font-normal text-ink-500">{t("en", "signup.optional")}</span>
                </>
              }
              autoComplete="family-name"
              value={form.lastName}
              onChange={(lastName) => set({ lastName })}
              problem={problem}
            />
            <div>
              <Field
                id="dob"
                label={t("en", "signup.birthDate")}
                type="date"
                required
                autoComplete="bday"
                value={form.dateOfBirth}
                onChange={(dateOfBirth) => set({ dateOfBirth })}
                problem={problem}
              />
              {/* Always there, so that a screen reader says what comes into it. */}
              <Text role="status" className="mt-1 text-sm">
                {possible
                  ? t("en", "details.dateAndAge", {
                      date: dateInWords(form.dateOfBirth),
                      age: ageOn(form.dateOfBirth, today()),
                    })
                  : null}
              </Text>
              {isTeen(user) ? (
                <Text emphasis="secondary" className="mt-1 text-sm">
                  {t("en", "profile.birthDateLocked")}
                </Text>
              ) : null}
            </div>
            <div>
              <Labelled id="country" label={t("en", "details.country")} problem={problem}>
                {(shared) => (
                  <select
                    {...shared}
                    aria-describedby="country-hint"
                    value={form.country}
                    onChange={(e) => setCountry(e.target.value as CountryCode)}
                  >
                    {all.map(({ code, name }) => (
                      <option key={code} value={code}>
                        {name}
                      </option>
                    ))}
                  </select>
                )}
              </Labelled>
              <Text id="country-hint" emphasis="secondary" className="mt-1 text-sm">
                {t("en", "details.countryHint")}
              </Text>
            </div>
            <div>
              <Labelled id="units" label={t("en", "profile.units")} problem={problem}>
                {(shared) => (
                  <select
                    {...shared}
                    aria-describedby="units-hint"
                    value={form.preferredUnits}
                    onChange={(e) =>
                      set({ preferredUnits: e.target.value as Form["preferredUnits"] })
                    }
                  >
                    <option value="imperial">{t("en", "profile.units.imperial")}</option>
                    <option value="metric">{t("en", "profile.units.metric")}</option>
                  </select>
                )}
              </Labelled>
              <Text id="units-hint" emphasis="secondary" className="mt-1 text-sm">
                {t("en", "profile.unitsHint")}
              </Text>
            </div>
          </Card>

          <Card className="flex flex-col gap-4">
            <div>
              <Heading level={2} className="!text-xl">
                {t("en", "profile.optionalTitle")}
              </Heading>
              <Text id="optional-use" emphasis="secondary" className="mt-1 text-sm">
                {t("en", "profile.optionalUse")}
              </Text>
            </div>
            <Labelled id="sex" label={t("en", "profile.sexAtBirth")} problem={problem}>
              {(shared) => (
                <select
                  {...shared}
                  aria-describedby="optional-use"
                  value={form.sexAtBirth}
                  onChange={(e) => set({ sexAtBirth: e.target.value as Form["sexAtBirth"] })}
                >
                  {/* Not the same as rather not saying, which is an answer. */}
                  <option value="">{t("en", "profile.notAnswered")}</option>
                  {SEXES.map(([value, name]) => (
                    <option key={value} value={value}>
                      {t("en", name)}
                    </option>
                  ))}
                </select>
              )}
            </Labelled>
            <div>
              <Field
                id="gender"
                label={t("en", "profile.gender")}
                value={form.genderIdentity}
                onChange={(genderIdentity) => set({ genderIdentity, genderDeclined: false })}
                problem={problem}
              />
              <Text emphasis="secondary" className="mt-1 text-sm">
                {t("en", "profile.genderHint")}
              </Text>
              <label className="mt-1 flex min-h-11 items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  className="h-5 w-5 shrink-0"
                  checked={form.genderDeclined}
                  onChange={(e) =>
                    set(
                      e.target.checked
                        ? { genderIdentity: "", genderDeclined: true }
                        : { genderDeclined: false },
                    )
                  }
                />
                {t("en", "profile.ratherNotSayGender")}
              </label>
            </div>
          </Card>
        </fieldset>

        <button type="submit" disabled={busy} className={MAIN_BUTTON}>
          {t("en", "action.save")}
        </button>
        {error || birthDate ? (
          <div role="alert">
            <Text emphasis="error" className="text-sm">
              {error ?? (birthDate ? t("en", birthDate) : null)}
            </Text>
            {birthDate ? <SupportLink /> : null}
          </div>
        ) : null}
        <div ref={area}>
          <Said className="">{said ? t("en", said) : null}</Said>
        </div>
      </form>
    </main>
  );
}
