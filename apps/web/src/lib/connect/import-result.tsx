"use client";

import { t } from "@familia/copy";
import { importLines, missingLines } from "@familia/records";
import { Card, Heading, Text } from "@familia/ui-web";

import type { ConnectImport, ConnectMissing } from "@familia/sdk";

/** What the last import could not bring in, for as long as it is so. */
export function MissingRecords({ missing }: { missing: ConnectMissing }) {
  return (
    <div className="mt-3 border-l-4 border-ink-900 pl-3">
      <Heading level={3} className="!text-base">
        {t("en", "connect.missing.title")}
      </Heading>
      <Lines lines={missingLines(missing)} />
    </div>
  );
}

/** What came in, and all that did not. */
export function ImportResult({ result }: { result: ConnectImport }) {
  return (
    <Card role="status" className="mt-4 w-full">
      <Heading level={3} data-focus tabIndex={-1} className="!text-base outline-none">
        {t("en", "connect.result.title")}
      </Heading>
      <Lines lines={importLines(result)} />
    </Card>
  );
}

const Lines = ({ lines }: { lines: string[] }) => (
  <ul className="mt-2 space-y-2">
    {lines.map((line) => (
      <li key={line}>
        <Text>{line}</Text>
      </li>
    ))}
  </ul>
);
