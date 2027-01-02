"use client";

import { t } from "@familia/copy";
import {
  DOCTOR_SHARE_HOURS,
  DOCTOR_SHARE_TIMES,
  type DoctorShareChoices,
  DoctorShareSection,
  type DoctorShareSecret,
} from "@familia/domain";
import { doctorSectionInWords, isShownToDoctor } from "@familia/records";
import { doctorShareProblem } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { useRouter } from "next/navigation";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";

import { api } from "@/lib/api";
import { MAIN_BUTTON } from "@/lib/buttons";
import { Handover } from "@/lib/doctor/handover";
import { SensitiveItems } from "@/lib/doctor/sensitive-items";
import { useFreshAuth } from "@/lib/fresh-auth";
import { LoadFailed } from "@/lib/load-failed";
import { useRefocus } from "@/lib/refocus";
import { whyNotSaved } from "@/lib/why-failed";

const ROW = "flex min-h-11 items-center gap-3 py-1";

/** Choosing what a doctor can see. Nothing is chosen beforehand, and no draft is kept. */
export default function NewDoctorSharePage() {
  const router = useRouter();
  const { withFreshAuth, freshAuthDialog } = useFreshAuth();
  const { area, refocus } = useRefocus<HTMLElement>();
  const [choices, setChoices] = useState<DoctorShareChoices | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [sections, setSections] = useState<DoctorShareSection[]>([]);
  const [chosen, setChosen] = useState<string[]>([]);
  const [hours, setHours] = useState<number>(DOCTOR_SHARE_HOURS.usual);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [secret, setSecret] = useState<DoctorShareSecret | null>(null);
  const button = useRef<HTMLButtonElement>(null);

  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      setChoices(await api.doctorShareChoices());
    } catch {
      setChoices(null);
      setLoadFailed(true);
    }
  }, []);
  useEffect(() => void load(), [load]);

  async function onMake(e: FormEvent) {
    e.preventDefault();
    if (!choices) return;
    setError(null);
    if (sections.length === 0) {
      setError(t("en", "doctor.new.needed"));
      return document.getElementById(`part-${DoctorShareSection.options[0]}`)?.focus();
    }
    setBusy(true);
    let isMade = false;
    try {
      const includeSensitive = choices.items
        .filter((item) => isShownToDoctor(item, sections, chosen))
        .map(({ kind, id }) => ({ kind, id }));
      const made = await withFreshAuth(() =>
        api.makeDoctorShare({ sections, includeSensitive, hours }),
      );
      if (made) {
        isMade = true;
        setSecret(made.result.secret);
      }
    } catch (err) {
      const problem = await doctorShareProblem(err);
      if (problem === "share_choice_changed") {
        await load();
        setError(t("en", "doctor.new.changed"));
      } else if (problem === "too_many_shares") setError(t("en", "doctor.new.tooMany"));
      else setError(whyNotSaved(err, t("en", "doctor.new.failed")));
    }
    setBusy(false);
    refocus(isMade ? null : button.current);
  }

  if (secret) {
    return (
      <main ref={area} className="mx-auto max-w-2xl px-4 py-8">
        <Heading level={1}>{t("en", "doctor.new")}</Heading>
        <Handover secret={secret} onClose={() => router.push("/me/doctor")} />
      </main>
    );
  }
  return (
    <main ref={area} className="mx-auto max-w-2xl px-4 py-8">
      <Heading level={1}>{t("en", "doctor.new.title")}</Heading>
      <Text className="mt-2">{t("en", "doctor.new.intro")}</Text>
      <Text emphasis="secondary" className="mt-2">
        {t("en", "doctor.new.neverIn")}
      </Text>
      <Text className="mt-2 font-medium">{t("en", "doctor.new.alwaysIn")}</Text>
      <Card className="mt-6">
        <form onSubmit={(e) => void onMake(e)} className="flex flex-col gap-3">
          <fieldset disabled={busy} className="flex min-w-0 flex-col gap-6">
            <fieldset className="min-w-0">
              <legend className="font-semibold">{t("en", "doctor.new.parts")}</legend>
              {DoctorShareSection.options.map((section) => (
                <label key={section} className={ROW}>
                  <input
                    id={`part-${section}`}
                    type="checkbox"
                    className="h-5 w-5 shrink-0"
                    checked={sections.includes(section)}
                    onChange={(e) => {
                      setError(null);
                      setSections(
                        e.target.checked
                          ? [...sections, section]
                          : sections.filter((other) => other !== section),
                      );
                    }}
                  />
                  {doctorSectionInWords(section)}
                </label>
              ))}
              <Text emphasis="secondary" className="text-sm">
                {t("en", "doctor.new.notes.about")}
              </Text>
            </fieldset>
            {loadFailed ? (
              <LoadFailed message={t("en", "doctor.loadFailed")} onRetry={() => void load()} />
            ) : choices ? (
              <SensitiveItems
                items={choices.items}
                sections={sections}
                chosen={chosen}
                onChange={setChosen}
              />
            ) : (
              <Text emphasis="secondary" className="text-sm">
                {t("en", "state.loading")}
              </Text>
            )}
            <fieldset className="min-w-0">
              <legend className="font-semibold">{t("en", "doctor.new.hours")}</legend>
              {DOCTOR_SHARE_TIMES.map((time) => (
                <label key={time} className={ROW}>
                  <input
                    type="radio"
                    name="hours"
                    className="h-5 w-5 shrink-0"
                    checked={hours === time}
                    onChange={() => setHours(time)}
                  />
                  {t("en", `doctor.new.hours.${time}`)}
                </label>
              ))}
            </fieldset>
          </fieldset>
          {choices?.hasUnchecked ? (
            <Text className="text-sm">{t("en", "doctor.new.unchecked")}</Text>
          ) : null}
          <Text className="font-medium">{t("en", "doctor.new.warning")}</Text>
          {error ? (
            <Text role="alert" emphasis="error" className="text-sm">
              {error}
            </Text>
          ) : null}
          <div>
            <button ref={button} type="submit" disabled={busy || !choices} className={MAIN_BUTTON}>
              {t("en", busy ? "doctor.new.making" : "doctor.new.make")}
            </button>
          </div>
        </form>
      </Card>
      {freshAuthDialog}
    </main>
  );
}
