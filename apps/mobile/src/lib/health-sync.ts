// Brings new numbers from the health app of the phone to the API. What is turned on, and how far
// each kind was read, is kept on this phone until they sign out. The numbers themselves are not.

import { t } from "@familia/copy";
import { ImportedMeasurement, type DayNumber } from "@familia/domain";
import { healthProfileProblem } from "@familia/sdk";
import * as SecureStore from "expo-secure-store";

import { api, getUserId } from "./api";
import { atSignOut } from "./at-sign-out";
import {
  HEALTH_TYPES,
  type HealthSource,
  type HealthType,
  type Last,
  type NewNumbers,
} from "./health-source";
import { whyFailed } from "./why-failed";

/** For each kind that is on. Null until it was read for the first time. */
type Kept = Partial<Record<HealthType, { last: Last | null }>>;

export type HealthView = {
  /** Null until we know what is turned on. */
  on: HealthType[] | null;
  /** Those that are on, but that the phone doesn't let us read. */
  notAllowed: HealthType[];
  /** When something was last asked for and saved. */
  lastAt: string | null;
  busy: boolean;
  /** What went wrong the last time, for the person. */
  problem: string | null;
  /** Something was there that can't be saved, such as a weight of 0. */
  leftOut: boolean;
};

/** The API takes more numbers for days at once, but not more measurements. */
const DAYS_AT_ONCE = 500;
const MEASUREMENTS_AT_ONCE = 200;

/** How soon after the last time the app does it again by itself. */
export const PAUSE = 15 * 60 * 1000;

const inBatches = <T>(all: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(all.length / size) }, (_, at) =>
    all.slice(at * size, (at + 1) * size),
  );

/** Someone else is signed in by now, or nobody. */
class NotTheirTurn extends Error {}

/** `weightUnit` is the one they chose for the app. */
type Person = { userId: string; weightUnit: "kg" | "lb" };

export class HealthSync {
  view: HealthView = {
    ...{ on: null, notAllowed: [], lastAt: null },
    ...{ busy: false, problem: null, leftOut: false },
  };
  private kept: Kept | null = null;
  private readonly listeners = new Set<() => void>();
  private running: Promise<void> | null = null;
  private begun = 0;
  /** Something failed that may work the next time. */
  private canTryAgain = false;
  private lastWrite: Promise<void> = Promise.resolve();
  /** They signed out. What still runs sends and keeps nothing any more. */
  private isOver = false;

  constructor(
    readonly source: HealthSource,
    /** Of the same person the unit may change, if they choose another one. */
    public person: Person,
  ) {}

  readonly subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  readonly current = () => this.view;

  /** What is turned on, and whether the phone still allows it. Fails if the phone can't tell. */
  async look(): Promise<void> {
    if (!this.kept) {
      const text = await SecureStore.getItemAsync(this.key);
      // Another call may have been faster, and something changed since.
      this.kept ??= read(text);
    }
    this.show({});
    const on = this.view.on ?? [];
    if (on.length === 0) return this.show({ notAllowed: [] });
    const allowed = await this.source.allowed();
    this.show({ notAllowed: on.filter((type) => !allowed.includes(type)) });
  }

  /** Asks the phone, and brings the kind in if it says yes. False if it says no. */
  async turnOn(type: HealthType): Promise<boolean> {
    if (!(await this.source.ask(type))) return false;
    await this.look();
    const before = this.kept?.[type];
    await this.change({ ...this.kept, [type]: before ?? { last: null } });
    // One that has begun doesn't know of this kind.
    await this.running;
    void this.bringIn();
    return true;
  }

  /** Nothing of this kind is read or sent from now on. */
  async turnOff(type: HealthType): Promise<void> {
    const { [type]: _, ...others } = this.kept ?? {};
    await this.change(others);
  }

  /**
   * Turns everything off, and then deletes all that was brought in. One can fail without the
   * other: `isKept` is false if the phone couldn't keep that everything is off.
   */
  async deleteAll(): Promise<{ isKept: boolean; isDeleted: boolean }> {
    const done = () => true;
    const failed = () => false;
    const isKept = await this.change({}).then(done, failed);
    await this.running;
    this.show({ problem: null, leftOut: false });
    const isDeleted = await api.deleteBroughtIn().then(done, failed);
    return { isKept, isDeleted };
  }

  /** When the app opens or comes back. Not each time that they look at something else shortly. */
  async bringInIfDue(): Promise<void> {
    if (Date.now() - this.begun >= PAUSE) await this.bringIn();
  }

  /** Never fails: `view.problem` says what went wrong. Two at once are one. */
  bringIn(): Promise<void> {
    this.running ??= this.run().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async run(): Promise<void> {
    try {
      await this.look();
      if (!this.view.on?.length) return;
      this.begun = Date.now();
      this.canTryAgain = false;
      this.show({ busy: true, problem: null, leftOut: false });
      for (const type of this.view.on) {
        if (!this.view.notAllowed.includes(type) && !(await this.bringInOne(type))) return;
      }
    } catch {
      this.fail(t("en", "healthApps.failed"));
    } finally {
      // The next time that the app opens, and not only after the pause.
      if (this.canTryAgain) this.begun = 0;
      this.show({ busy: false });
    }
  }

  /** False if there is no point in going on with the others. */
  private async bringInOne(type: HealthType): Promise<boolean> {
    // eslint-disable-next-line security/detect-object-injection -- one of our own names
    const mine = this.kept?.[type];
    // Turned off, or off and on again, since this began.
    // eslint-disable-next-line security/detect-object-injection -- one of our own names
    const isStillOn = () => mine !== undefined && this.kept?.[type] === mine;
    if (!isStillOn()) return true;
    const now = new Date();
    let found: NewNumbers;
    try {
      const { weightUnit } = this.person;
      found = await this.source.read(type, { last: mine?.last ?? null, now, weightUnit });
    } catch {
      this.fail(t("en", "healthApps.failed"));
      return true;
    }
    try {
      if (!(await this.send(found, isStillOn))) return true;
    } catch (err) {
      if (err instanceof NotTheirTurn) return false;
      if ((await healthProfileProblem(err)) === "too_many_entries") {
        this.show({ problem: t("en", "healthApps.tooMany") });
        return true;
      }
      this.fail(whyFailed(err, t("en", "healthApps.failed")));
      return false;
    }
    const last = { at: now.toISOString(), ...(found.anchor && { anchor: found.anchor }) };
    // If the phone can't keep it, the same numbers are sent again, which changes nothing.
    await this.change({ ...this.kept, [type]: { last } }).catch(() => undefined);
    return true;
  }

  /** False if the kind was turned off meanwhile. */
  private async send(found: NewNumbers, isStillOn: () => boolean): Promise<boolean> {
    const mayGoOn = () => {
      // The request would go to whoever is signed in now.
      if (this.isOver || getUserId() !== this.person.userId) throw new NotTheirTurn();
      return isStillOn();
    };
    const capturedAt = new Date().toISOString();
    for (const batch of inBatches(found.days, DAYS_AT_ONCE)) {
      if (!mayGoOn()) return false;
      await api.ingestWearableSamples(
        batch.map((one) => ({
          ...one,
          source: this.source.app,
          unit: UNITS[one.metric],
          capturedAt,
        })),
      );
    }
    const good = found.measurements.flatMap((one) => {
      const { success, data } = ImportedMeasurement.safeParse(one);
      return success ? [data] : [];
    });
    if (good.length < found.measurements.length) this.show({ leftOut: true });
    for (const batch of inBatches(good, MEASUREMENTS_AT_ONCE)) {
      if (!mayGoOn()) return false;
      await api.importMeasurements(batch);
    }
    return mayGoOn();
  }

  private get key() {
    return keyOf(this.person.userId);
  }

  /** After it, nothing is written any more. */
  async end(): Promise<void> {
    this.isOver = true;
    await this.lastWrite;
  }

  /** What is on now counts at once. It fails if the phone can't keep it for the next time. */
  private async change(next: Kept): Promise<void> {
    this.kept = next;
    this.show({});
    const write = this.lastWrite.then(async () => {
      if (!this.isOver) await SecureStore.setItemAsync(this.key, JSON.stringify(this.kept));
    });
    this.lastWrite = write.catch(() => undefined);
    await write;
  }

  private fail(problem: string) {
    this.canTryAgain = true;
    this.show({ problem });
  }

  private show(some: Partial<HealthView>) {
    const { kept } = this;
    // eslint-disable-next-line security/detect-object-injection -- our own names
    const on = kept && HEALTH_TYPES.filter((type) => kept[type]);
    const times = Object.values(kept ?? {}).flatMap(({ last }) => (last ? [last.at] : []));
    const next = { ...this.view, ...some, on, lastAt: times.sort().at(-1) ?? null };
    next.notAllowed = next.notAllowed.filter((type) => on?.includes(type));
    this.view = next;
    for (const listener of this.listeners) listener();
  }
}

const keyOf = (userId: string) => `familia.health.${userId}`;

const UNITS: Record<DayNumber["metric"], string> = {
  steps: "steps",
  sleep_minutes: "min",
  heart_rate_low: "/min",
  heart_rate_high: "/min",
  spo2_low: "%",
  spo2_high: "%",
};

/** What this phone kept. Something that can't be read counts as nothing turned on. */
function read(text: string | null): Kept {
  if (!text) return {};
  try {
    const kept = JSON.parse(text) as Kept;
    return Object.fromEntries(
      HEALTH_TYPES.flatMap((type) => {
        // eslint-disable-next-line security/detect-object-injection -- one of our own names
        const one = kept[type];
        return one ? [[type, { last: one.last ?? null }]] : [];
      }),
    );
  } catch {
    return {};
  }
}

let last: HealthSync | null = null;

/** The same one for every screen, and another one for someone else. */
export function healthSyncOf(source: HealthSource, person: Person): HealthSync {
  if (last?.source !== source || last.person.userId !== person.userId) {
    last = new HealthSync(source, person);
  }
  // Not another one: two could read at once.
  last.person = person;
  return last;
}

// Nothing is on for whoever signs in next, also if that is the same person: they turn it on again.
atSignOut(async (userId) => {
  const mine = last;
  last = null;
  await mine?.end();
  if (userId) await SecureStore.deleteItemAsync(keyOf(userId));
});
