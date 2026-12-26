"use client";

import { t } from "@familia/copy";
import { SecondStepCode, secondStepCodeKind } from "@familia/domain";
import {
  isConflict,
  isProblem,
  secondStepProblem,
  type SecondStepSetup,
  type SecondStepStatus,
} from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { type FormEvent, type ReactNode, useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import { useFreshAuth } from "@/lib/fresh-auth";
import { QrCode } from "@/lib/qr-code";
import { useRefocus } from "@/lib/refocus";

// The secret and the recovery codes live only in this page's memory, and are gone
// when it closes. Never put them in browser storage or in an address.
//
// They count only from the last step on, after the person said that they saved the
// codes. An answer can get lost, so after a failure the page asks the API how things
// are before it says anything.
type NewCodes = { setId: string; recoveryCodes: string[] };

const FEW_CODES = 3;
const PRIMARY =
  "rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900";
const SECONDARY =
  "rounded-md border border-zinc-300 px-4 py-2 text-sm disabled:opacity-50 dark:border-zinc-700";

export default function SecurityPage() {
  const { withFreshAuth, freshAuthDialog } = useFreshAuth();
  const { area, refocus } = useRefocus<HTMLElement>();
  const [status, setStatus] = useState<SecondStepStatus | null>(null);
  const [setup, setSetup] = useState<SecondStepSetup | null>(null);
  const [newCodes, setNewCodes] = useState<NewCodes | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  /** How things are now, or null if we cannot tell. */
  const load = useCallback(async () => {
    const now = await api.secondStepStatus().catch(() => null);
    if (now) setStatus(now);
    return now;
  }, []);

  useEffect(() => {
    void load().then((now) => {
      if (!now) setMessage(t("en", "secondStep.loadFailed"));
    });
  }, [load]);

  /** Runs one action. `failed` says how things are now. */
  async function act(
    action: () => Promise<void>,
    failed: (now: SecondStepStatus) => string = () => t("en", "secondStep.failed"),
  ) {
    const opener = document.activeElement;
    setBusy(true);
    setMessage(null);
    try {
      await action();
    } catch (err) {
      const now = await load();
      if (!now) setMessage(t("en", "secondStep.loadFailed"));
      else setMessage(isConflict(err) ? t("en", "secondStep.changed") : failed(now));
    } finally {
      setBusy(false);
      refocus(opener);
    }
  }

  const onSetUp = () =>
    act(async () => {
      const made = await withFreshAuth(() => api.setUpSecondStep());
      if (made) setSetup(made.result);
    });

  const onNewCodes = () =>
    act(async () => {
      const made = await withFreshAuth(() => api.newRecoveryCodes());
      if (made) setNewCodes(made.result);
    });

  const onTurnOff = () =>
    act(
      async () => {
        if (!(await withFreshAuth(() => api.turnOffSecondStep()))) return;
        setStatus({ on: false, turnedOnAt: null, recoveryCodesLeft: 0, codeSetId: null });
        setMessage(t("en", "secondStep.nowOff"));
      },
      (now) => t("en", now.on ? "secondStep.stillOn" : "secondStep.nowOff"),
    );

  /** Back to the overview, from a setup or from new codes. */
  function onLeave(why: string | null) {
    setSetup(null);
    setNewCodes(null);
    setMessage(why);
    refocus();
    void load();
  }

  let content: ReactNode = message ? null : (
    <Text emphasis="secondary">{t("en", "state.loading")}</Text>
  );
  if (newCodes) {
    content = <ReplaceCodes {...newCodes} load={load} onLeave={onLeave} />;
  } else if (setup) {
    content = <SetUp setup={setup} load={load} onLeave={onLeave} />;
  } else if (status?.on) {
    content = (
      <TurnedOn status={status} busy={busy} onNewCodes={onNewCodes} onTurnOff={onTurnOff} />
    );
  } else if (status) {
    content = <TurnedOff busy={busy} onSetUp={onSetUp} />;
  }

  return (
    <main ref={area} className="mx-auto max-w-2xl px-4 py-8">
      <div className="flex items-baseline justify-between gap-4">
        <Heading level={1}>{t("en", "secondStep.title")}</Heading>
        <a href="/home" className="text-xs text-zinc-500 underline">
          {t("en", "nav.home")}
        </a>
      </div>
      <Text emphasis="secondary" className="mt-2">
        {t("en", "secondStep.intro")}
      </Text>
      <div role="status">
        {message ? (
          <Card className="mt-4">
            <Text data-focus tabIndex={-1} className="text-sm font-medium outline-none">
              {message}
            </Text>
          </Card>
        ) : null}
      </div>
      <div className="mt-4">{content}</div>
      {freshAuthDialog}
    </main>
  );
}

function TurnedOff({ busy, onSetUp }: { busy: boolean; onSetUp: () => Promise<void> }) {
  return (
    <Card className="flex flex-col items-start gap-3">
      <Text data-focus tabIndex={-1} className="outline-none">
        <strong>{t("en", "secondStep.off")}</strong>
      </Text>
      <Text emphasis="secondary" className="text-sm">
        {t("en", "secondStep.need")}
      </Text>
      <Heading level={3}>{t("en", "secondStep.lossTitle")}</Heading>
      <Text className="text-sm">{t("en", "secondStep.loss")}</Text>
      <Text className="text-sm">{t("en", "secondStep.othersOut")}</Text>
      <button type="button" disabled={busy} onClick={() => void onSetUp()} className={PRIMARY}>
        {t("en", "secondStep.setUp")}
      </button>
    </Card>
  );
}

type ViewProps = {
  load: () => Promise<SecondStepStatus | null>;
  onLeave: (why: string | null) => void;
};

/** The step turns on with the code from the app, which comes last. */
function SetUp({ setup, load, onLeave }: ViewProps & { setup: SecondStepSetup }) {
  const { area, refocus } = useRefocus<HTMLDivElement>();
  const [saved, setSaved] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const entered = SecondStepCode.safeParse(code);
  const isAppCode = entered.success && secondStepCodeKind(entered.data) !== "recovery";

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(setup.secret);
      setCopied(t("en", "secondStep.keyCopied"));
    } catch {
      setCopied(t("en", "secondStep.keyNotCopied"));
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.confirmSecondStep({ setupId: setup.setupId, code });
      return onLeave(t("en", "secondStep.nowOn"));
    } catch (err) {
      const problem = await secondStepProblem(err, code);
      const now = problem === "wrong_code" ? null : await load();
      if (now?.on) {
        const mine = now.codeSetId === setup.setupId;
        return onLeave(t("en", mine ? "secondStep.nowOn" : "secondStep.onElsewhere"));
      }
      if (now && problem === "setup_ended") {
        return onLeave(t("en", "secondStep.problem.setup_ended"));
      }
      setCode("");
      if (problem === "wrong_code") setError(t("en", "secondStep.problem.wrong_code"));
      else setError(t("en", now ? "secondStep.stillOff" : "secondStep.noAnswer"));
    }
    setBusy(false);
    refocus();
  }

  return (
    <Card>
      <Text emphasis="secondary" className="text-sm">
        {t("en", "secondStep.nothingYet")}
      </Text>
      <Heading level={3} data-focus tabIndex={-1} className="mt-3 outline-none">
        {t("en", "secondStep.scanTitle")}
      </Heading>
      <Text className="mt-2 text-sm">{t("en", "secondStep.scan")}</Text>
      <div className="mt-3">
        <QrCode text={setup.uri} label={t("en", "secondStep.qrLabel")} />
      </div>
      <a href={setup.uri} className="mt-3 inline-block py-1 text-sm underline">
        {t("en", "secondStep.openApp")}
      </a>
      <Text className="mt-2 text-sm">{t("en", "secondStep.typeKey")}</Text>
      {/* In groups of four, which are easier to copy. Apps ignore the spaces. */}
      <p className="mt-1 break-words font-mono text-sm" data-testid="setup-key">
        {setup.secret.match(/.{1,4}/g)?.join(" ")}
      </p>
      <button type="button" onClick={() => void onCopy()} className={`mt-2 ${SECONDARY}`}>
        {t("en", "secondStep.copyKey")}
      </button>
      <Text role="status" className="mt-1 text-sm">
        {copied}
      </Text>

      <Heading level={3} className="mt-6">
        {t("en", "secondStep.saveTitle")}
      </Heading>
      <SaveCodes codes={setup.recoveryCodes} saved={saved} onSaved={setSaved} />

      <Heading level={3} className="mt-6">
        {t("en", "secondStep.codeTitle")}
      </Heading>
      <Text className="mt-2 text-sm">{t("en", "secondStep.undoNote")}</Text>
      <form onSubmit={(e) => void onSubmit(e)} className="mt-3 flex flex-col gap-3">
        <label htmlFor="app-code" className="text-sm font-medium">
          {t("en", "secondStep.codeLabel")}
        </label>
        <div ref={area}>
          <input
            id="app-code"
            data-focus
            inputMode="numeric"
            autoComplete="one-time-code"
            aria-describedby={saved ? undefined : "save-first"}
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="w-full max-w-xs rounded-md border border-zinc-300 bg-white px-3 py-2 text-center text-lg tracking-widest dark:border-zinc-700 dark:bg-zinc-900"
          />
        </div>
        {saved ? null : (
          <Text id="save-first" emphasis="secondary" className="text-sm">
            {t("en", "secondStep.saveFirst")}
          </Text>
        )}
        {error ? (
          <Text role="alert" emphasis="error" className="text-sm">
            {error}
          </Text>
        ) : null}
        <div className="flex gap-3">
          <button type="submit" disabled={busy || !saved || !isAppCode} className={PRIMARY}>
            {t("en", "secondStep.turnOn")}
          </button>
          <button type="button" disabled={busy} onClick={() => onLeave(null)} className={SECONDARY}>
            {t("en", "action.cancel")}
          </button>
        </div>
      </form>
    </Card>
  );
}

/** The old codes work until the person has saved these and says so. */
function ReplaceCodes({ setId, recoveryCodes, load, onLeave }: ViewProps & NewCodes) {
  const { area, refocus } = useRefocus<HTMLDivElement>();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onUse() {
    setBusy(true);
    setError(null);
    try {
      await api.useRecoveryCodes(setId);
      return onLeave(t("en", "secondStep.codesChanged"));
    } catch (err) {
      const ended = await isProblem(err, "codes_ended");
      const now = await load();
      if (now?.codeSetId === setId) return onLeave(t("en", "secondStep.codesChanged"));
      if (now && !now.on) return onLeave(t("en", "secondStep.changed"));
      if (now && ended) return onLeave(t("en", "secondStep.codesEnded"));
      setError(t("en", now ? "secondStep.codesNotChanged" : "secondStep.noAnswer"));
    }
    setBusy(false);
    refocus();
  }

  return (
    <Card>
      <Heading level={3} data-focus tabIndex={-1} className="outline-none">
        {t("en", "secondStep.codesTitle")}
      </Heading>
      <Text className="mt-2 text-sm">{t("en", "secondStep.oldCodesWork")}</Text>
      <SaveCodes codes={recoveryCodes} saved={saved} onSaved={setSaved} />
      {error ? (
        <Text role="alert" emphasis="error" className="mt-3 text-sm">
          {error}
        </Text>
      ) : null}
      <div ref={area} className="mt-3 flex flex-wrap gap-3">
        <button
          type="button"
          data-focus
          disabled={busy || !saved}
          onClick={() => void onUse()}
          className={PRIMARY}
        >
          {t("en", "secondStep.useCodes")}
        </button>
        <button type="button" disabled={busy} onClick={() => onLeave(null)} className={SECONDARY}>
          {t("en", "secondStep.keepOldCodes")}
        </button>
      </div>
    </Card>
  );
}

function SaveCodes({
  codes,
  saved,
  onSaved,
}: {
  codes: string[];
  saved: boolean;
  onSaved: (saved: boolean) => void;
}) {
  function onDownload() {
    const text = t("en", "secondStep.file", {
      date: new Date().toLocaleDateString(),
      codes: codes.join("\n"),
    });
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = t("en", "secondStep.fileName");
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <Text className="mt-2 text-sm">{t("en", "secondStep.codesIntro")}</Text>
      <ul className="mt-4 grid gap-x-6 gap-y-2 font-mono text-sm sm:grid-cols-2">
        {codes.map((code) => (
          <li key={code} className="whitespace-nowrap">
            {code}
          </li>
        ))}
      </ul>
      <button type="button" onClick={onDownload} className={`mt-4 ${SECONDARY}`}>
        {t("en", "secondStep.download")}
      </button>
      <label className="mt-3 flex items-center gap-2 py-2 text-sm">
        <input type="checkbox" checked={saved} onChange={(e) => onSaved(e.target.checked)} />
        {t("en", "secondStep.savedThese")}
      </label>
    </>
  );
}

function TurnedOn({
  status,
  busy,
  onNewCodes,
  onTurnOff,
}: {
  status: SecondStepStatus;
  busy: boolean;
  onNewCodes: () => Promise<void>;
  onTurnOff: () => Promise<void>;
}) {
  const [asking, setAsking] = useState(false);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  function ask(now: boolean) {
    setAsking(now);
    refocus();
  }

  return (
    <Card className="flex flex-col items-start gap-3">
      <Text data-focus tabIndex={-1} className="outline-none">
        <strong>
          {t("en", "secondStep.on", {
            date: new Date(status.turnedOnAt ?? "").toLocaleDateString(),
          })}
        </strong>
      </Text>
      <Text className="text-sm">
        {t("en", "secondStep.codesLeft", { count: status.recoveryCodesLeft })}
      </Text>
      {status.recoveryCodesLeft <= FEW_CODES ? (
        <Text className="text-sm">{t("en", "secondStep.fewCodes")}</Text>
      ) : null}
      <Text className="text-sm">{t("en", "secondStep.newPhone")}</Text>
      <button type="button" disabled={busy} onClick={() => void onNewCodes()} className={SECONDARY}>
        {t("en", "secondStep.newCodes")}
      </button>

      <div ref={area} className="w-full">
        {asking ? (
          <div className="border-t border-zinc-200 pt-3 dark:border-zinc-800">
            <Text data-focus tabIndex={-1} className="text-sm outline-none">
              {t("en", "secondStep.turnOffConfirm")}
            </Text>
            <div className="mt-3 flex gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => void onTurnOff()}
                className={PRIMARY}
              >
                {t("en", "secondStep.turnOffYes")}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => ask(false)}
                className={SECONDARY}
              >
                {t("en", "secondStep.keepOn")}
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            data-focus
            disabled={busy}
            onClick={() => ask(true)}
            className={SECONDARY}
          >
            {t("en", "secondStep.turnOff")}
          </button>
        )}
      </div>
    </Card>
  );
}
