"use client";

import { t } from "@familia/copy";
import { connectProblem, isNotFound, mayHaveWorked } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { useState } from "react";

import { api } from "@/lib/api";
import { AskFirst } from "@/lib/ask-first";
import { MAIN_BUTTON } from "@/lib/buttons";
import { ImportResult, MissingRecords } from "@/lib/connect/import-result";
import { StartButton } from "@/lib/connect/start-button";
import { useDates } from "@/lib/dates";
import { dateInWords } from "@/lib/records/dates";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { Settled } from "@/lib/settled";
import { whyNotSaved } from "@/lib/why-failed";

import type { ConnectImport, HealthConnection } from "@familia/sdk";

type Props = {
  connection: HealthConnection;
  reload: () => Promise<void>;
  onDisconnected: () => void;
};

/** One connection: whose records they are, bringing them in, and ending it. */
export function ConnectionCard({ connection, reload, onDisconnected }: Props) {
  const { id, lastImportAt, isPersonConfirmed, isOtherBirthDate } = connection;
  const name = connection.name ?? t("en", "connect.unknownSystem");
  const { day } = useDates();
  const [busy, setBusy] = useState(false);
  const [hasEnded, setEnded] = useState(false);
  const [result, setResult] = useState<ConnectImport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  async function why(err: unknown): Promise<string> {
    switch (await connectProblem(err)) {
      case "import_running":
        return t("en", "connect.importRunning");
      case "system_unreachable":
        return t("en", "connect.importUnreachable", { name });
      case "other_birth_date":
        return t("en", "connect.person.otherBirthDate");
      default: {
        const isUnsure = navigator.onLine && mayHaveWorked(err);
        if (isUnsure) return t("en", "connect.importUnsure");
        return whyNotSaved(err, t("en", "connect.importFailed"));
      }
    }
  }

  async function onImport() {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await api.importRecords(id));
    } catch (err) {
      if ((await connectProblem(err)) === "sign_in_again") setEnded(true);
      else setError(await why(err));
    }
    // Also after an error: some may have come in, or the connection may be gone.
    await reload();
    setBusy(false);
    refocus();
  }

  const mustSignIn = connection.mustSignInAgain || hasEnded;
  return (
    <Card>
      <Heading level={3} className="!text-lg [overflow-wrap:anywhere]">
        {name}
      </Heading>
      {lastImportAt ? (
        <Text emphasis="secondary" className="text-sm">
          {t("en", "connect.lastImport", { date: day(lastImportAt) })}
        </Text>
      ) : null}
      {connection.missing && !result ? <MissingRecords missing={connection.missing} /> : null}
      <div ref={area}>
        {connection.name === null ? (
          <Text className="mt-2">{t("en", "connect.unknownSystem.about")}</Text>
        ) : isOtherBirthDate ? (
          <Text className="mt-2">{t("en", "connect.person.otherBirthDate")}</Text>
        ) : !isPersonConfirmed ? (
          <WhoseRecords
            connection={connection}
            name={name}
            onYes={async () => {
              await reload();
              refocus();
            }}
          />
        ) : mustSignIn ? (
          <div className="mt-2">
            <Text data-focus tabIndex={-1} className="outline-none">
              {t("en", "connect.ended")}
            </Text>
            <StartButton system={connection.system} name={name} isAgain />
          </div>
        ) : (
          <button
            type="button"
            {...(!error && !result ? { "data-focus": true } : {})}
            disabled={busy}
            onClick={() => void onImport()}
            className={MAIN_BUTTON}
          >
            {t("en", lastImportAt ? "connect.importAgain" : "connect.import")}
          </button>
        )}
        <Text role="status" className={busy ? "mt-3" : "sr-only"}>
          {busy ? t("en", "connect.importing") : ""}
        </Text>
        <Said failed>{error}</Said>
        {result ? <ImportResult result={result} /> : null}
      </div>
      <div className="mt-4">
        <AskFirst
          open={t("en", "connect.disconnect")}
          label={t("en", "connect.disconnectLabel", { name })}
          title={t("en", "connect.disconnect.title", { name })}
          yes={t("en", "connect.disconnect")}
          no={t("en", "connect.disconnect.no")}
          failed={t("en", "connect.disconnect.failed")}
          onYes={async () => {
            await api.disconnect(id).catch((err: unknown) => {
              if (!isNotFound(err)) throw err;
            });
            onDisconnected();
          }}
        >
          <Text className="text-sm">{t("en", "connect.disconnect.about")}</Text>
        </AskFirst>
      </div>
    </Card>
  );
}

/** Someone who looks after a child or a parent can have picked that person's records there. */
function WhoseRecords({
  connection,
  name,
  onYes,
}: {
  connection: HealthConnection;
  name: string;
  onYes: () => Promise<void>;
}) {
  const { locale } = useDates();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();
  const birthDate = connection.patient?.birthDate;

  async function onClick() {
    const opener = document.activeElement;
    setBusy(true);
    setError(null);
    try {
      await api.confirmConnectionPerson(connection.id);
    } catch (err) {
      const isOther = (await connectProblem(err)) === "other_birth_date";
      const other = t("en", "connect.person.otherBirthDate");
      setError(isOther ? other : whyNotSaved(err, t("en", "connect.person.failed")));
      setBusy(false);
      return refocus(opener);
    }
    await onYes();
  }

  return (
    <Settled className="mt-3">
      <div ref={area}>
        <Heading level={3} className="!text-base">
          {t("en", "connect.person.title")}
        </Heading>
        <Text className="mt-1">{t("en", "connect.person.about", { name })}</Text>
        <Text className="mt-2 [overflow-wrap:anywhere]">
          <strong>{connection.patient?.name ?? t("en", "connect.person.noName")}</strong>
          {birthDate ? (
            <span className="block">
              {t("en", "connect.person.birthDate", {
                date: dateInWords(locale, { value: birthDate, precision: "day" }),
              })}
            </span>
          ) : null}
        </Text>
        <Text emphasis="secondary" className="mt-2 text-sm">
          {t("en", "connect.person.why")}
        </Text>
        <button
          type="button"
          disabled={busy}
          onClick={() => void onClick()}
          className={MAIN_BUTTON}
        >
          {t("en", "connect.person.yes")}
        </button>
        <Said failed>{error}</Said>
      </div>
    </Settled>
  );
}
