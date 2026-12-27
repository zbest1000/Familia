"use client";

import { t } from "@familia/copy";
import { ageOn, CountryCode, isBirthDate, TEXT_LIMITS } from "@familia/domain";
import { Card, Heading, Text } from "@familia/ui-web";
import { type FormEvent, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { MAIN_BUTTON, SECOND_BUTTON } from "@/lib/buttons";
import {
  Field,
  type FieldProblem,
  findHalfFilled,
  findProblem,
  goToProblem,
  Labelled,
} from "@/lib/field";
import { Settled } from "@/lib/settled";

/** As the person typed them. `country` is empty until they choose one. */
export type Details = {
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  country: CountryCode | "";
};
export type AllDetails = Details & { country: CountryCode };

export const NO_DETAILS: Details = { firstName: "", lastName: "", dateOfBirth: "", country: "" };

/** Today where this person is, as YYYY-MM-DD. */
export function today(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

const inWords = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
/** "4 March 1990", which nobody can read as the third of April. */
export const dateInWords = (date: string) => inWords.format(new Date(date));

/** Every country, by its name. A name that only the code is known of is left as that. */
export function countries(): { code: CountryCode; name: string }[] {
  const names = new Intl.DisplayNames("en", { type: "region" });
  return CountryCode.options
    .map((code) => ({ code, name: names.of(code) ?? code }))
    .sort((a, b) => a.name.localeCompare(b.name, "en"));
}

/**
 * What we need to know about a person. The date of birth is said back in words with the age
 * that follows, in the same way for every age: a wrong year can't be put right later, and
 * nothing here may hint at which age matters.
 *
 * `onEdit` hears of every change at once, so that the browser's Back and Forward can't bring
 * back what was corrected. `onDone` gets them when Continue has found nothing wrong.
 *
 * `askAbout`: the date that is stored, or null if none is. A different one is asked about
 * once more, because a wrong one would close an account that is in use.
 */
export function DetailsForm({
  details,
  askAbout,
  onEdit,
  onDone,
}: {
  details: Details;
  askAbout?: string | null;
  onEdit: (some: Partial<Details>) => void;
  onDone: (details: AllDetails) => void;
}) {
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const [asking, setAsking] = useState<AllDetails | null>(null);
  const question = useRef<HTMLHeadingElement>(null);
  const all = useMemo(countries, []);

  const { firstName, lastName, dateOfBirth, country } = details;
  const set = (some: Partial<Details>) => {
    onEdit(some);
    setProblem(null);
  };
  const possible = isBirthDate(dateOfBirth, today());

  function check(area: HTMLFormElement): FieldProblem | null {
    const limit = TEXT_LIMITS.personName;
    const names = findProblem([
      {
        id: "firstName",
        label: t("en", "signup.firstName"),
        value: firstName,
        limit,
        needed: t("en", "signup.noName"),
        isName: true,
      },
      { id: "lastName", label: t("en", "signup.lastName"), value: lastName, limit, isName: true },
    ]);
    if (names) return names;
    const half = findHalfFilled(area);
    if (half) return half;
    if (!dateOfBirth) return { id: "dob", message: t("en", "signup.noBirthDate") };
    if (!possible) return { id: "dob", message: t("en", "signup.birthDateWrong") };
    if (!country) return { id: "country", message: t("en", "details.noCountry") };
    return null;
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const found = check(e.currentTarget);
    flushSync(() => setProblem(found));
    if (found) return goToProblem(found);
    if (!country) return;
    const complete = { ...details, country };
    if (askAbout === undefined || askAbout === dateOfBirth) return onDone(complete);
    flushSync(() => setAsking(complete));
    question.current?.focus();
  }

  function onChangeDate() {
    flushSync(() => setAsking(null));
    document.getElementById("dob")?.focus();
  }

  if (asking) {
    return (
      <Settled className="mt-6">
        <Card className="flex flex-col gap-3">
          <Heading level={2} ref={question} tabIndex={-1} className="!text-xl outline-none">
            {t("en", "details.isDateRight", { date: dateInWords(asking.dateOfBirth) })}
          </Heading>
          <button type="button" onClick={() => onDone(asking)} className={MAIN_BUTTON}>
            {t("en", "details.dateIsRight")}
          </button>
          <button type="button" onClick={onChangeDate} className={SECOND_BUTTON}>
            {t("en", "details.changeDate")}
          </button>
        </Card>
      </Settled>
    );
  }

  return (
    <Card className="mt-6">
      {/* noValidate: the browser would say what is missing in its own words. */}
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <Field
          id="firstName"
          label={t("en", "signup.firstName")}
          required
          autoComplete="given-name"
          value={firstName}
          onChange={(value) => set({ firstName: value })}
          problem={problem}
        />
        <Field
          id="lastName"
          label={
            <>
              {t("en", "signup.lastName")}{" "}
              <span className="font-normal text-zinc-500">{t("en", "signup.optional")}</span>
            </>
          }
          autoComplete="family-name"
          value={lastName}
          onChange={(value) => set({ lastName: value })}
          problem={problem}
        />
        <div>
          <Field
            id="dob"
            label={t("en", "signup.birthDate")}
            type="date"
            required
            autoComplete="bday"
            value={dateOfBirth}
            onChange={(value) => set({ dateOfBirth: value })}
            problem={problem}
          />
          {/* Always there, so that a screen reader says what comes into it. */}
          <Text role="status" className="mt-1 text-sm">
            {possible
              ? t("en", "details.dateAndAge", {
                  date: dateInWords(dateOfBirth),
                  age: ageOn(dateOfBirth, today()),
                })
              : null}
          </Text>
        </div>
        <Labelled id="country" label={t("en", "details.country")} problem={problem}>
          {(shared) => (
            <select
              {...shared}
              required
              aria-describedby={["country-hint", shared["aria-describedby"]]
                .filter(Boolean)
                .join(" ")}
              value={country}
              onChange={(e) => set({ country: e.target.value as CountryCode | "" })}
            >
              <option value="">{t("en", "details.chooseCountry")}</option>
              {all.map(({ code, name }) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </select>
          )}
        </Labelled>
        <Text id="country-hint" emphasis="secondary" className="-mt-3 text-sm">
          {t("en", "details.countryHint")}
        </Text>
        <button type="submit" className={MAIN_BUTTON}>
          {t("en", "action.continue")}
        </button>
      </form>
    </Card>
  );
}

/** What the API gets of the details. The time zone comes from the browser. */
export const toSend = ({ firstName, dateOfBirth, country }: AllDetails) => ({
  firstName: firstName.trim(),
  dateOfBirth,
  country,
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
});
