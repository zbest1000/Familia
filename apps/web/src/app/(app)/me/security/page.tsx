"use client";

import { type CopyKey, t } from "@familia/copy";
import { SecondStepCode, secondStepCodeKind } from "@familia/domain";
import {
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
// THE RULE: an answer can get lost after the change was made. So this page says how
// things are only from the API's answer to that very request, or from a status that
// it loaded afterwards. With neither, it says that it does not know, shows no status,
// and tells people to keep everything that may still work. `howItIs` puts a status
// into words, by comparing IDs and never by assuming that a request worked or failed.

type Codes = { setId: string; recoveryCodes: string[]; before: string | null };
/** Codes that this page got. `before`: the ID of those that worked until then. */
type Made = { kind: "setup" | "codes"; id: string; before: string | null };
/** What we cannot tell: anything at all, how a change went, or if these codes work. */
type Unsure = "page" | "change" | Made;

const NOT_CHANGED: CopyKey = "secondStep.failed";

/** What a status means for someone who has these codes. */
function howItIs(now: SecondStepStatus, made: Made): CopyKey {
  if (made.kind === "setup") {
    if (!now.on) return "secondStep.setupUnused";
    return now.codeSetId === made.id ? "secondStep.nowOn" : "secondStep.onElsewhere";
  }
  if (!now.on) return "secondStep.codesOff";
  if (now.codeSetId === made.id) return "secondStep.codesChanged";
  return now.codeSetId === made.before ? "secondStep.oldCodesKept" : "secondStep.codesElsewhere";
}

function unsureText(unsure: Unsure): CopyKey {
  if (unsure === "page") return "secondStep.loadFailed";
  if (unsure === "change") return "secondStep.unsure";
  return unsure.kind === "setup" ? "secondStep.unsureSetup" : "secondStep.unsureCodes";
}

const FEW_CODES = 3;
const PRIMARY =
  "rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900";
const SECONDARY =
  "rounded-md border border-zinc-300 px-4 py-2 text-sm disabled:opacity-50 dark:border-zinc-700";

export default function SecurityPage() {
  const { withFreshAuth, freshAuthDialog } = useFreshAuth();
  const { area, refocus } = useRefocus<HTMLElement>();
  // Null while we do not know. Then no status is shown.
  const [status, setStatus] = useState<SecondStepStatus | null>(null);
  const [unsure, setUnsure] = useState<Unsure | null>(null);
  const [setup, setSetup] = useState<SecondStepSetup | null>(null);
  const [newCodes, setNewCodes] = useState<Codes | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<CopyKey | null>(null);
  /** "Check again" got no answer either. */
  const [stillNone, setStillNone] = useState(false);

  /** How things are now, or null if we cannot tell. */
  const load = useCallback(async () => {
    const now = await api.secondStepStatus().catch(() => null);
    setStatus(now);
    return now;
  }, []);

  useEffect(() => {
    void load().then((now) => setUnsure(now ? null : "page"));
  }, [load]);

  /**
   * Runs one action. `failed` says how things are after one that got no good answer.
   * `replaced`: the recovery codes are no longer those from before.
   */
  async function act(
    action: () => Promise<void>,
    failed: (now: SecondStepStatus, replaced: boolean) => CopyKey,
  ) {
    const opener = document.activeElement;
    const shown = status;
    setBusy(true);
    setMessage(null);
    try {
      await action();
    } catch {
      const now = await load();
      if (!now) setUnsure("change");
      else setMessage(failed(now, now.codeSetId !== shown?.codeSetId));
    } finally {
      setBusy(false);
      refocus(opener);
    }
  }

  const onSetUp = () =>
    act(
      async () => {
        const made = await withFreshAuth(() => api.setUpSecondStep());
        if (made) setSetup(made.result);
      },
      (now) => (now.on ? "secondStep.changed" : NOT_CHANGED),
    );

  const onNewCodes = () =>
    act(
      async () => {
        const made = await withFreshAuth(() => api.newRecoveryCodes());
        const before = status?.codeSetId ?? null;
        if (made) setNewCodes({ ...made.result, before });
      },
      (now, replaced) => {
        if (!now.on) return "secondStep.changed";
        return replaced ? "secondStep.codesElsewhere" : NOT_CHANGED;
      },
    );

  const onTurnOff = () =>
    act(
      async () => {
        if (!(await withFreshAuth(() => api.turnOffSecondStep()))) return;
        setStatus({ on: false, turnedOnAt: null, recoveryCodesLeft: 0, codeSetId: null });
        setMessage("secondStep.nowOff");
      },
      (now, replaced) => {
        if (!now.on) return "secondStep.nowOff";
        return replaced ? "secondStep.stillOnNewCodes" : "secondStep.stillOn";
      },
    );

  /** Back to the overview, from a setup or from new codes. */
  function onLeave(why: CopyKey | null, stillUnsure: Unsure | null = null) {
    setSetup(null);
    setNewCodes(null);
    setMessage(why);
    setUnsure(stillUnsure);
    setStillNone(false);
    refocus();
  }

  /** The API said that these codes work now, so there is nothing to ask. */
  function onInUse(made: Made, count: number) {
    const turnedOnAt = made.kind === "setup" ? new Date().toISOString() : status?.turnedOnAt;
    const now = {
      on: true,
      turnedOnAt: turnedOnAt ?? null,
      recoveryCodesLeft: count,
      codeSetId: made.id,
    };
    setStatus(now);
    onLeave(howItIs(now, made));
  }

  async function onCheckAgain() {
    const opener = document.activeElement;
    setBusy(true);
    setStillNone(false);
    const now = await load();
    setBusy(false);
    if (now) return onLeave(unsure && typeof unsure === "object" ? howItIs(now, unsure) : null);
    setStillNone(true);
    refocus(opener);
  }

  const view = { load, onInUse, onLeave };
  let content: ReactNode = <Text emphasis="secondary">{t("en", "state.loading")}</Text>;
  if (newCodes) {
    content = <ReplaceCodes {...view} codes={newCodes} />;
  } else if (setup) {
    content = <SetUp {...view} setup={setup} />;
  } else if (status?.on) {
    content = (
      <TurnedOn status={status} busy={busy} onNewCodes={onNewCodes} onTurnOff={onTurnOff} />
    );
  } else if (status) {
    content = <TurnedOff busy={busy} onSetUp={onSetUp} />;
  } else if (unsure) {
    content = (
      <Card className="flex flex-col items-start gap-3">
        <Text role="alert" data-focus tabIndex={-1} className="outline-none">
          {t("en", unsureText(unsure))}
        </Text>
        <button
          type="button"
          disabled={busy}
          onClick={() => void onCheckAgain()}
          className={PRIMARY}
        >
          {t("en", busy ? "action.checking" : "action.checkAgain")}
        </button>
        <Text role="status" className="text-sm">
          {stillNone ? t("en", "action.stillNoAnswer") : null}
        </Text>
      </Card>
    );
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
              {t("en", message)}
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
  onInUse: (made: Made, count: number) => void;
  onLeave: (why: CopyKey | null, unsure?: Unsure) => void;
};

/** Leaves after asking how things are: another tab, or a lost answer, may have changed them. */
async function leaveWith(made: Made, { load, onLeave }: ViewProps): Promise<void> {
  const now = await load();
  if (now) onLeave(howItIs(now, made));
  else onLeave(null, made);
}

/** The step turns on with the code from the app, which comes last. */
function SetUp({ setup, ...view }: ViewProps & { setup: SecondStepSetup }) {
  const made: Made = { kind: "setup", id: setup.setupId, before: null };
  const { area, refocus } = useRefocus<HTMLDivElement>();
  const [saved, setSaved] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<CopyKey | null>(null);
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
      return view.onInUse(made, setup.recoveryCodes.length);
    } catch (err) {
      const problem = await secondStepProblem(err, code);
      setCode("");
      if (problem === "wrong_code") setError("secondStep.problem.wrong_code");
      else {
        const now = await view.load();
        if (now?.on) return view.onLeave(howItIs(now, made));
        if (now && problem === "setup_ended") return view.onLeave("secondStep.problem.setup_ended");
        setError(now ? "secondStep.stillOff" : "secondStep.noAnswer");
      }
    }
    setBusy(false);
    refocus();
  }

  function onCancel() {
    setBusy(true);
    void leaveWith(made, view);
  }

  return (
    <Card>
      {error === "secondStep.noAnswer" ? null : (
        <Text emphasis="secondary" className="text-sm">
          {t("en", "secondStep.nothingYet")}
        </Text>
      )}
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
            {t("en", error)}
          </Text>
        ) : null}
        <div className="flex gap-3">
          <button type="submit" disabled={busy || !saved || !isAppCode} className={PRIMARY}>
            {t("en", "secondStep.turnOn")}
          </button>
          <button type="button" disabled={busy} onClick={onCancel} className={SECONDARY}>
            {t("en", "action.cancel")}
          </button>
        </div>
      </form>
    </Card>
  );
}

/** The old codes work until the person has saved these and says so. */
function ReplaceCodes({ codes, ...view }: ViewProps & { codes: Codes }) {
  const { setId, recoveryCodes, before } = codes;
  const made: Made = { kind: "codes", id: setId, before };
  const { area, refocus } = useRefocus<HTMLDivElement>();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<CopyKey | null>(null);

  async function onUse() {
    setBusy(true);
    setError(null);
    try {
      await api.useRecoveryCodes(setId);
      return view.onInUse(made, recoveryCodes.length);
    } catch (err) {
      const ended = await isProblem(err, "codes_ended");
      const now = await view.load();
      if (now && now.codeSetId !== before) return view.onLeave(howItIs(now, made));
      if (now && ended) return view.onLeave("secondStep.codesEnded");
      setError(now ? "secondStep.codesNotChanged" : "secondStep.noAnswerCodes");
    }
    setBusy(false);
    refocus();
  }

  function onKeep() {
    setBusy(true);
    void leaveWith(made, view);
  }

  return (
    <Card>
      <Heading level={3} data-focus tabIndex={-1} className="outline-none">
        {t("en", "secondStep.codesTitle")}
      </Heading>
      {error === "secondStep.noAnswerCodes" ? null : (
        <Text className="mt-2 text-sm">{t("en", "secondStep.oldCodesWork")}</Text>
      )}
      <SaveCodes codes={recoveryCodes} saved={saved} onSaved={setSaved} />
      {error ? (
        <Text role="alert" emphasis="error" className="mt-3 text-sm">
          {t("en", error)}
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
        <button type="button" disabled={busy} onClick={onKeep} className={SECONDARY}>
          {t("en", "secondStep.keepOldCodes")}
        </button>
      </div>
    </Card>
  );
}

/** The person's own time, such as 2026-12-26-143105. */
function fileTime(date: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  const day = [date.getFullYear(), two(date.getMonth() + 1), two(date.getDate())];
  const time = [date.getHours(), date.getMinutes(), date.getSeconds()].map(two).join("");
  return [...day, time].join("-");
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
  // In the file and its name, to tell it from an earlier one.
  const [madeAt] = useState(() => new Date());

  function onDownload() {
    const text = t("en", "secondStep.file", {
      date: madeAt.toLocaleString(),
      codes: codes.join("\n"),
    });
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = t("en", "secondStep.fileName", { time: fileTime(madeAt) });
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
          {status.turnedOnAt
            ? t("en", "secondStep.on", { date: new Date(status.turnedOnAt).toLocaleDateString() })
            : t("en", "secondStep.onNoDate")}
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
