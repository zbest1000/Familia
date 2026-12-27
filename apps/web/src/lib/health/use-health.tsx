"use client";

import { t } from "@familia/copy";
import { isAgainstNone, isDenied, type HealthProfile, type NoneStatement } from "@familia/domain";
import { Text } from "@familia/ui-web";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";

import { api } from "@/lib/api";
import { LoadFailed } from "@/lib/load-failed";
import { CALLS } from "@/lib/records/calls";
import { useSession } from "@/lib/session";

import type { SavedRecord } from "@/lib/records/kinds";
import type { HealthProfileChanges } from "@familia/sdk";

export const ANSWERED_BY_RECORDS = ["allergies", "medications", "conditions"] as const;
export type AnsweringKind = (typeof ANSWERED_BY_RECORDS)[number];
export type Records = Record<AnsweringKind, SavedRecord[]>;

/** The statement that each of them ends. */
export const STATEMENT_OF = {
  allergies: "noAllergies",
  medications: "noMedications",
  conditions: "noConditions",
} as const satisfies Record<AnsweringKind, NoneStatement>;

/** Those that "I have none" can't stand beside. */
const thatCount = (records: SavedRecord[]) => records.filter(isAgainstNone);

/** Not one that a doctor has ruled out: the person doesn't have it, and never had. */
export const isTheirs = (record: SavedRecord) => !isDenied({ verificationStatus: "", ...record });

type Loaded = {
  profile: HealthProfile;
  /** Those that "I have none" can't stand beside. */
  records: Records;
  /** Also those that are over, or that a doctor ruled out. */
  all: Records;
};
type Health = Loaded & {
  /** Saves it, and shows what the API then has. */
  change: (what: HealthProfileChanges) => Promise<void>;
  /**
   * Looks again, after something was saved on another way. Gives the statements that ended
   * since, also if the answer that would have said so was lost, and what is saved now: null if
   * it could not be loaded.
   */
  reload: () => Promise<{ ended: NoneStatement[]; now: HealthProfile | null }>;
};

const HealthContext = createContext<Health | null>(null);

export function useHealth(): Health {
  const health = useContext(HealthContext);
  if (!health) throw new Error("useHealth needs HealthAnswers around it");
  return health;
}

async function load(): Promise<Loaded> {
  const [profile, allergies = [], medications = [], conditions = []] = await Promise.all([
    api.getHealthProfile(),
    ...ANSWERED_BY_RECORDS.map((kind) =>
      // eslint-disable-next-line security/detect-object-injection -- one of three names
      CALLS[kind].list(),
    ),
  ] as const);
  return {
    profile,
    records: {
      allergies: thatCount(allergies),
      medications: thatCount(medications),
      conditions: thatCount(conditions),
    },
    all: { allergies, medications, conditions },
  };
}

const STATEMENTS: NoneStatement[] = [
  "noAllergies",
  "noMedications",
  "noConditions",
  "familyHistoryNone",
];

/** Loads what someone answered, for all that is inside. */
export function HealthAnswers({ children }: { children: ReactNode }) {
  const { refresh } = useSession();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);

  const start = useCallback(async () => {
    setFailed(false);
    try {
      setLoaded(await load());
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => void start(), [start]);

  if (!loaded) {
    return (
      <main className="mx-auto max-w-md px-4 py-16">
        {failed ? (
          <LoadFailed message={t("en", "health.loadFailed")} onRetry={() => void start()} />
        ) : (
          <Text emphasis="secondary">{t("en", "state.loading")}</Text>
        )}
      </main>
    );
  }

  async function change(what: HealthProfileChanges) {
    const profile = await api.changeHealthProfile(what);
    setLoaded((before) => before && { ...before, profile });
    // It belongs to the account, which the profile page shows.
    if (what.answers?.sexAtBirth || what.clear?.includes("sexAtBirth")) await refresh();
  }

  async function reload() {
    const before = loaded?.profile.answers ?? {};
    const now = await load().catch(() => null);
    setLoaded(now);
    if (!now) {
      // What is on the page may not be so any more. What was typed is still in the drafts.
      setFailed(true);
      return { ended: [], now: null };
    }
    const ended = STATEMENTS.filter(
      // eslint-disable-next-line security/detect-object-injection -- one of our own names
      (key) => before[key]?.state === "answered" && !now.profile.answers[key],
    );
    return { ended, now: now.profile };
  }

  return <HealthContext value={{ ...loaded, change, reload }}>{children}</HealthContext>;
}
