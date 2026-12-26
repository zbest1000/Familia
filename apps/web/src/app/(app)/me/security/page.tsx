"use client";

import { t } from "@familia/copy";
import { SecondStepCode } from "@familia/domain";
import { isConflict, secondStepProblem, type SecondStepStatus } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { type FormEvent, type ReactNode, useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import { useFreshAuth } from "@/lib/fresh-auth";
import { QrCode } from "@/lib/qr-code";

// The secret and the recovery codes live only in this page's memory, and are gone
// when it closes. Never put them in browser storage or in an address.
type Setup = { setupId: string; secret: string; uri: string };
type Codes = { codes: string[]; justTurnedOn: boolean };

const FEW_CODES = 3;
const PRIMARY =
  "rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900";
const SECONDARY =
  "rounded-md border border-zinc-300 px-4 py-2 text-sm disabled:opacity-50 dark:border-zinc-700";

export default function SecurityPage() {
  const { withFreshAuth, freshAuthDialog } = useFreshAuth();
  const [status, setStatus] = useState<SecondStepStatus | null>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [codes, setCodes] = useState<Codes | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setStatus(await api.secondStepStatus());
    } catch {
      setMessage(t("en", "secondStep.loadFailed"));
    }
  }, []);

  useEffect(() => void load(), [load]);

  /** Runs one action, and shows how things are now if it no longer applies. */
  async function act(action: () => Promise<void>) {
    setBusy(true);
    setMessage(null);
    try {
      await action();
    } catch (err) {
      setMessage(t("en", isConflict(err) ? "secondStep.changed" : "secondStep.failed"));
      if (isConflict(err)) await load();
    } finally {
      setBusy(false);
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
      if (made) setCodes({ codes: made.result.recoveryCodes, justTurnedOn: false });
    });

  const onTurnOff = () =>
    act(async () => {
      if (!(await withFreshAuth(() => api.turnOffSecondStep()))) return;
      await load();
      setMessage(t("en", "secondStep.nowOff"));
    });

  let content: ReactNode = message ? null : (
    <Text emphasis="secondary">{t("en", "state.loading")}</Text>
  );
  if (codes) {
    content = (
      <RecoveryCodes
        {...codes}
        onDone={() => {
          setCodes(null);
          void load();
        }}
      />
    );
  } else if (setup) {
    content = (
      <ConfirmApp
        setup={setup}
        onConfirmed={(recoveryCodes) => {
          setSetup(null);
          setCodes({ codes: recoveryCodes, justTurnedOn: true });
        }}
        onEnded={(why) => {
          setSetup(null);
          setMessage(why);
          void load();
        }}
      />
    );
  } else if (status?.on) {
    content = (
      <TurnedOn status={status} busy={busy} onNewCodes={onNewCodes} onTurnOff={onTurnOff} />
    );
  } else if (status) {
    content = <TurnedOff busy={busy} onSetUp={onSetUp} />;
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <div className="flex items-baseline justify-between gap-4">
        <Heading level={1}>{t("en", "secondStep.title")}</Heading>
        <a href="/home" className="text-xs text-zinc-500 underline">
          Home
        </a>
      </div>
      <Text emphasis="secondary" className="mt-2">
        {t("en", "secondStep.intro")}
      </Text>
      <Text role="status" className="mt-4 text-sm">
        {message}
      </Text>
      <div className="mt-4">{content}</div>
      {freshAuthDialog}
    </main>
  );
}

function TurnedOff({ busy, onSetUp }: { busy: boolean; onSetUp: () => Promise<void> }) {
  return (
    <Card className="flex flex-col items-start gap-3">
      <Text>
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

function ConfirmApp({
  setup,
  onConfirmed,
  onEnded,
}: {
  setup: Setup;
  onConfirmed: (recoveryCodes: string[]) => void;
  onEnded: (why: string | null) => void;
}) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { recoveryCodes } = await api.confirmSecondStep({ setupId: setup.setupId, code });
      onConfirmed(recoveryCodes);
    } catch (err) {
      const problem = await secondStepProblem(err);
      if (problem === "setup_ended") return onEnded(t("en", `secondStep.problem.${problem}`));
      setCode("");
      setError(t("en", `secondStep.problem.${problem}`));
      setBusy(false);
    }
  }

  return (
    <Card>
      <Heading level={3}>{t("en", "secondStep.scanTitle")}</Heading>
      <Text className="mt-2 text-sm">{t("en", "secondStep.scan")}</Text>
      <div className="mt-3">
        <QrCode text={setup.uri} label={t("en", "secondStep.qrLabel")} />
      </div>
      <Text className="mt-3 text-sm">{t("en", "secondStep.typeKey")}</Text>
      {/* In groups of four, which are easier to copy. Apps ignore the spaces. */}
      <p className="mt-1 break-words font-mono text-sm" data-testid="setup-key">
        {setup.secret.match(/.{1,4}/g)?.join(" ")}
      </p>

      <Heading level={3} className="mt-6">
        {t("en", "secondStep.codeTitle")}
      </Heading>
      <form onSubmit={(e) => void onSubmit(e)} className="mt-2 flex flex-col gap-3">
        <label htmlFor="app-code" className="text-sm font-medium">
          {t("en", "secondStep.codeLabel")}
        </label>
        <input
          id="app-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          required
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="w-full max-w-xs rounded-md border border-zinc-300 bg-white px-3 py-2 text-center text-lg tracking-widest dark:border-zinc-700 dark:bg-zinc-900"
        />
        {error ? (
          <Text role="alert" className="text-sm text-red-600">
            {error}
          </Text>
        ) : null}
        <div className="flex gap-3">
          <button
            type="submit"
            disabled={busy || !SecondStepCode.safeParse(code).success}
            className={PRIMARY}
          >
            {t("en", "secondStep.turnOn")}
          </button>
          <button type="button" disabled={busy} onClick={() => onEnded(null)} className={SECONDARY}>
            {t("en", "action.cancel")}
          </button>
        </div>
      </form>
    </Card>
  );
}

function RecoveryCodes({ codes, justTurnedOn, onDone }: Codes & { onDone: () => void }) {
  const [saved, setSaved] = useState(false);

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
    <Card>
      <Text role="status" className="text-sm">
        {t("en", justTurnedOn ? "secondStep.nowOn" : "secondStep.oldCodesEnded")}
      </Text>
      <Heading level={3} className="mt-4">
        {t("en", "secondStep.codesTitle")}
      </Heading>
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
      <label className="mt-5 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
        {t("en", "secondStep.savedThese")}
      </label>
      <button type="button" disabled={!saved} onClick={onDone} className={`mt-3 ${PRIMARY}`}>
        {t("en", "secondStep.done")}
      </button>
    </Card>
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
  return (
    <Card className="flex flex-col items-start gap-3">
      <Text>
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
      <button type="button" disabled={busy} onClick={() => void onNewCodes()} className={SECONDARY}>
        {t("en", "secondStep.newCodes")}
      </button>

      {asking ? (
        <div className="w-full border-t border-zinc-200 pt-3 dark:border-zinc-800">
          <Text className="text-sm">{t("en", "secondStep.turnOffConfirm")}</Text>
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
              onClick={() => setAsking(false)}
              className={SECONDARY}
            >
              {t("en", "secondStep.keepOn")}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" disabled={busy} onClick={() => setAsking(true)} className={SECONDARY}>
          {t("en", "secondStep.turnOff")}
        </button>
      )}
    </Card>
  );
}
