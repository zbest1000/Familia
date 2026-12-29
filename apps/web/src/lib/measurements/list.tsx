"use client";

import { t } from "@familia/copy";
import {
  bmiOfReading,
  type Measurement,
  type MeasurementKind,
  type TypedHeight,
} from "@familia/domain";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import { MAIN_LINK, SECOND_BUTTON } from "@/lib/buttons";
import { useDates } from "@/lib/dates";
import { WriterName } from "@/lib/doctor/written-by";
import { measureInWords } from "@/lib/health/form";
import { LoadFailed } from "@/lib/load-failed";
import { Chart } from "@/lib/measurements/chart";
import { dayInWords, editPage, KINDS, NEW, valueInWords } from "@/lib/measurements/words";
import { KindHead } from "@/lib/record-looks";

/** As many as are shown at first, and with each press on the button. */
const PART = 30;

type Loaded = { is: "loading" } | { is: "failed" } | { is: "here"; all: Measurement[] };

/** Their height. Null if they haven't said one. */
type Height = { is: "loading" } | { is: "failed" } | { is: "here"; typed: TypedHeight | null };

/** Only asked for beside a weight: each look at the health answers is in the activity log. */
async function loadHeight(all: Measurement[]): Promise<Height> {
  if (!all.some(({ reading }) => reading.kind === "weight")) return { is: "here", typed: null };
  try {
    const { heightCm } = (await api.getHealthProfile()).answers;
    return { is: "here", typed: heightCm?.state === "answered" ? heightCm.typed : null };
  } catch {
    return { is: "failed" };
  }
}

export function MeasurementList() {
  const [loaded, setLoaded] = useState<Loaded>({ is: "loading" });
  const [height, setHeight] = useState<Height>({ is: "loading" });
  const [chosen, setChosen] = useState<MeasurementKind | null>(null);

  const load = useCallback(async () => {
    try {
      const all = await api.listMeasurements();
      setLoaded({ is: "here", all });
      setHeight(await loadHeight(all));
    } catch {
      setLoaded({ is: "failed" });
    }
  }, []);
  useEffect(() => void load(), [load]);

  function onRetry() {
    setLoaded({ is: "loading" });
    void load();
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <KindHead kind="measurements">
        <Heading level={1}>{t("en", "measurements.title")}</Heading>
      </KindHead>
      <Text emphasis="secondary" className="mt-1">
        {t("en", "measurements.intro")}
      </Text>
      <Link href={NEW} className={`mt-4 ${MAIN_LINK}`}>
        {t("en", "measurements.add")}
      </Link>
      {loaded.is === "here" ? (
        <Kinds
          all={loaded.all}
          // What they measured last, until they choose.
          kind={chosen ?? loaded.all[0]?.reading.kind ?? "weight"}
          onChoose={setChosen}
          height={height}
        />
      ) : loaded.is === "failed" ? (
        <LoadFailed
          className="mt-6"
          message={t("en", "measurements.loadFailed")}
          onRetry={onRetry}
        />
      ) : (
        <Text emphasis="secondary" className="mt-6">
          {t("en", "state.loading")}
        </Text>
      )}
    </main>
  );
}

function Kinds({
  all,
  kind,
  onChoose,
  height,
}: {
  all: Measurement[];
  kind: MeasurementKind;
  onChoose: (kind: MeasurementKind) => void;
  height: Height;
}) {
  const entries = all.filter(({ reading }) => reading.kind === kind);
  return (
    <>
      <div
        role="group"
        aria-label={t("en", "measurements.which")}
        className="mt-6 flex flex-wrap gap-2"
      >
        {KINDS.map((one) => (
          <button
            key={one}
            type="button"
            aria-pressed={one === kind}
            onClick={() => onChoose(one)}
            className={
              one === kind
                ? "min-h-11 max-w-full rounded-3xl border border-ink-900 bg-ink-900 px-5 py-2 text-base font-medium text-white"
                : SECOND_BUTTON
            }
          >
            {t("en", `measurements.kind.${one}`)}
          </button>
        ))}
      </div>
      {entries.length === 0 ? (
        <Card className="mt-4">
          <Text emphasis="secondary">{t("en", `measurements.none.${kind}`)}</Text>
        </Card>
      ) : (
        // Another one for each kind, so that it starts again as a chart and with the newest.
        <Entries key={kind} kind={kind} entries={entries} height={height} />
      )}
    </>
  );
}

function Entries({
  kind,
  entries,
  height,
}: {
  kind: MeasurementKind;
  entries: Measurement[];
  height: Height;
}) {
  const [shown, setShown] = useState(PART);
  const typed = height.is === "here" ? height.typed : null;
  return (
    <>
      <div className="mt-4">
        <Chart kind={kind} entries={entries} height={typed} />
      </div>
      <Heading level={2} className="mt-8 !text-xl">
        {t("en", "measurements.list")}
      </Heading>
      {kind === "weight" ? <AboutBmi height={height} /> : null}
      <Card className="mt-3 !p-0">
        <ul className="divide-y divide-ink-200">
          {entries.slice(0, shown).map((entry) => (
            <Entry key={entry.id} entry={entry} height={typed} />
          ))}
        </ul>
      </Card>
      {entries.length > shown ? (
        <button
          type="button"
          onClick={() => setShown(shown + PART)}
          className={`mt-4 ${SECOND_BUTTON}`}
        >
          {t("en", "measurements.more")}
        </button>
      ) : null}
    </>
  );
}

function AboutBmi({ height }: { height: Height }) {
  if (height.is === "loading") return null;
  if (height.is === "failed") {
    return (
      <Text emphasis="secondary" className="mt-1 text-sm">
        {t("en", "measurements.bmi.failed")}
      </Text>
    );
  }
  if (height.typed) {
    return (
      <Text emphasis="secondary" className="mt-1 text-sm">
        {t("en", "measurements.bmi.about", { height: measureInWords(height.typed) })}
      </Text>
    );
  }
  return (
    <div className="mt-1 text-sm">
      <Text emphasis="secondary">{t("en", "measurements.bmi.noHeight")}</Text>
      <Link href="/me/health" className="inline-flex min-h-11 items-center underline">
        {t("en", "measurements.bmi.addHeight")}
      </Link>
    </div>
  );
}

function Entry({ entry, height }: { entry: Measurement; height: TypedHeight | null }) {
  const { locale } = useDates();
  const { id, reading, measuredOn, notes, source, changedByUser } = entry;
  const [value, date] = [valueInWords(reading), dayInWords(locale, measuredOn)];
  const bmi = bmiOfReading(reading, height);
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-4 px-4 py-3">
      <div className="min-w-0 [overflow-wrap:anywhere]">
        <p className="flex flex-wrap items-baseline gap-x-4">
          <span className="text-lg font-medium">{value}</span>
          {bmi === null ? null : (
            <span className="text-ink-600">{t("en", "measurements.bmi", { value: bmi })}</span>
          )}
        </p>
        <p className="text-sm text-ink-600">{date}</p>
        {source === "clinician_reported" ? (
          <>
            <p className="text-sm text-ink-600">
              {[
                t("en", "record.source.clinician_reported"),
                ...(changedByUser ? [t("en", "record.changedByYou")] : []),
              ].join(" · ")}
            </p>
            <WriterName id={id} />
          </>
        ) : null}
        {notes ? <p className="mt-1 whitespace-pre-wrap text-sm">{notes}</p> : null}
      </div>
      <Link
        href={editPage(id)}
        aria-label={t("en", "measurements.changeOne", { value, date })}
        className="inline-flex min-h-11 min-w-11 items-center underline"
      >
        {t("en", "measurements.change")}
      </Link>
    </li>
  );
}
