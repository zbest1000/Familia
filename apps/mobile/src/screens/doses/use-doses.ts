import { dayOfDose, type DayDose, type DoseState } from "@familia/domain";
import { useEffect, useRef, useState, type RefObject } from "react";

import { outboxNow, useOutbox } from "../../lib/glance/outbox";
import { useHere } from "../../lib/use-here";
import { useLoad, type Loaded } from "../../ui";

/** What the API has saved about a dose. */
export type Change =
  | { is: "marked"; medicationId: string; at: string; state: DoseState; markId: string }
  | { is: "undone"; markId: string };

/** What a tap on a dose needs of the page that it is on. */
export type DosePage = {
  /**
   * Loads the page again, as long as it is there. A single dose may be gone from it meanwhile, as in
   * a fold that they closed, and the page still has to show what is saved. If it fails, one quiet
   * line says that the page may be old.
   */
  reload: () => Promise<void>;
  /** The API has saved it, so the page shows it from now on, also if it can't be loaded again. */
  onSaved: (change: Change) => void;
  /** Whether the last time that it asked brought no answer. Then a line stands above all doses. */
  isLost: RefObject<boolean>;
  /** What `settled` of the outbox was when the page was asked for. It knows nothing of later ones. */
  knows: number;
  /** How often they have touched the page. */
  touches: RefObject<number>;
};

/** `doses` with one change in it. `today` is the day of the answer that they are from. */
function withChange(doses: DayDose[], change: Change, today: string): DayDose[] {
  if (change.is === "marked") {
    const { medicationId, at, state, markId } = change;
    return doses.map((dose) =>
      !dose.asNeeded && dose.medicationId === medicationId && dose.at === at
        ? { ...dose, state, markId }
        : dose,
    );
  }
  return doses.flatMap((dose) => {
    if (dose.markId !== change.markId) return [dose];
    // One as needed was only there because it was marked.
    if (dose.asNeeded) return [];
    const state = dayOfDose(dose.at) < today ? "not_recorded" : "open";
    return [{ ...dose, state, markId: null }];
  });
}

/**
 * Loads the doses of a page. What was saved since they were asked for is in them, so a dose never
 * looks as if a mark was not saved only because the page could not be loaded again. `update` puts
 * the changed doses into the answer.
 */
export function useDoses<T extends { now: string }>(
  ask: () => Promise<T>,
  otherwise: string,
  update: (answer: T, change: (doses: DayDose[]) => DayDose[]) => T,
): Loaded<T> & { page: DosePage } {
  const isHere = useHere();
  const asked = useRef(0);
  const isLost = useRef(false);
  const touches = useRef(0);
  /** With the number of the last question before it. Only the answer to a later one knows of it. */
  const [changes, setChanges] = useState<{ change: Change; after: number }[]>([]);

  const { data, ...loaded } = useLoad(async () => {
    const number = ++asked.current;
    const knows = outboxNow().settled;
    try {
      const answer = await ask();
      isLost.current = false;
      return { answer, number, knows };
    } catch (err) {
      isLost.current = true;
      throw err;
    }
  }, otherwise);

  // Something from a watch or Siri was settled, so the doses may be other ones now.
  const { settled } = useOutbox();
  const { refresh } = loaded;
  const heard = useRef(settled);
  useEffect(() => {
    const isNew = settled > heard.current;
    heard.current = settled;
    if (isNew) void refresh();
  }, [settled, refresh]);

  const since = data ? changes.filter(({ after }) => after >= data.number) : [];
  const withChanges = (answer: T): T => {
    const today = dayOfDose(answer.now);
    return update(answer, (doses) =>
      since.reduce((all, { change }) => withChange(all, change, today), doses),
    );
  };
  // Without a change it is the answer itself, and not a new one each time.
  const shown = data && (since.length > 0 ? withChanges(data.answer) : data.answer);
  const page: DosePage = {
    reload: async () => {
      if (isHere()) await loaded.refresh();
    },
    onSaved: (change) => {
      const after = asked.current;
      setChanges((all) => [...all, { change, after }]);
    },
    knows: data?.knows ?? 0,
    isLost,
    touches,
  };
  return { ...loaded, data: shown, page };
}
