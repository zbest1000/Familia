"use client";

import { t } from "@familia/copy";
import { DoctorCode, plainDoctorCode } from "@familia/domain";
import { isNotFound } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { type FormEvent, useEffect, useRef, useState } from "react";

import { apiSignedOut } from "@/lib/api";
import { MAIN_BUTTON, SECOND_BUTTON } from "@/lib/buttons";
import { SharedView } from "@/lib/doctor/view";
import { Write } from "@/lib/doctor/write";
import { Field, type FieldProblem, goToProblem } from "@/lib/field";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { whyNotSaved } from "@/lib/why-failed";

import type { DoctorView } from "@familia/domain";

/** As the API makes them: 32 random bytes. */
const WELL_FORMED = /^[A-Za-z0-9_-]{43}$/;

type Opened = { token: string; code: string; view: DoctorView };

/**
 * What a person shows a doctor. As on the page of an emergency card, nobody signs in here, a
 * session in this browser is not sent along, and the token stays behind the "#". The code is
 * only in the memory of this page, so loading it again asks for it again.
 */
export default function DoctorPage() {
  /** Undefined until the page has looked at its own address. */
  const [token, setToken] = useState<string | null>();
  const [opened, setOpened] = useState<Opened | null>(null);
  const [typed, setTyped] = useState("");
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const { area, refocus } = useRefocus<HTMLElement>();

  useEffect(() => {
    const read = () => {
      const found = window.location.hash.slice(1);
      setToken(WELL_FORMED.test(found) ? found : null);
      // Another link in the same tab.
      setOpened(null);
      setTyped("");
      setError(null);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  async function onOpen(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaid(null);
    const code = plainDoctorCode(typed);
    const wrong = DoctorCode.safeParse(code).success
      ? null
      : { id: "code", message: t("en", "doctor.open.codeNeeded") };
    setProblem(wrong);
    if (wrong) return goToProblem(wrong);
    if (!token) return;
    setBusy(true);
    let isOpen = false;
    try {
      const { view } = await apiSignedOut.openDoctorShare(token, code);
      if (window.location.hash === `#${token}`) {
        isOpen = true;
        setTyped("");
        setOpened({ token, code, view });
      }
    } catch (err) {
      setError(
        isNotFound(err)
          ? t("en", "doctor.open.gone")
          : whyNotSaved(err, t("en", "doctor.open.failed")),
      );
    }
    setBusy(false);
    refocus(isOpen ? null : button.current);
  }

  function onClose() {
    setOpened(null);
    setSaid(t("en", "doctor.view.closed"));
    refocus();
  }

  return (
    <main ref={area} className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-8">
      {opened ? (
        <>
          <SharedView view={opened.view} />
          <Write token={opened.token} code={opened.code} />
          <div>
            <button type="button" onClick={onClose} className={SECOND_BUTTON}>
              {t("en", "doctor.view.close")}
            </button>
          </div>
        </>
      ) : (
        <>
          <Heading level={1}>{t("en", "doctor.open.title")}</Heading>
          <Said className="">{said}</Said>
          {token === null ? <Text role="alert">{t("en", "doctor.open.noLink")}</Text> : null}
          {token ? (
            <Card>
              <Text>{t("en", "doctor.open.intro")}</Text>
              <form noValidate onSubmit={(e) => void onOpen(e)} className="mt-4">
                <fieldset disabled={busy} className="flex min-w-0 flex-col items-start gap-3">
                  <Field
                    id="code"
                    label={t("en", "doctor.open.code")}
                    inputMode="numeric"
                    autoComplete="off"
                    value={typed}
                    onChange={setTyped}
                    problem={problem}
                  />
                  {error ? (
                    <Text role="alert" emphasis="error" className="text-sm">
                      {error}
                    </Text>
                  ) : null}
                  <button ref={button} type="submit" className={MAIN_BUTTON}>
                    {t("en", busy ? "doctor.open.opening" : "doctor.open.open")}
                  </button>
                </fieldset>
              </form>
            </Card>
          ) : null}
        </>
      )}
    </main>
  );
}
