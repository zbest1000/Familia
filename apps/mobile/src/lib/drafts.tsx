import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { newDraftBox, type DraftBox } from "./in-memory";

/** Why a form was not saved. `field` is the one that it is about, if it is one. */
export type FormProblem = {
  field: string | null;
  message: string;
  /** No answer came, or one that says nothing: nobody knows whether it was saved. */
  isUnsure?: boolean;
};

/** One form, also while its screen is not there. */
export type Draft = {
  /** What was typed. Undefined while it is as it was at first. */
  values?: unknown;
  /** The ID is the same for each try, until it is saved: by it the API knows a repeat. */
  tried?: { id: string; since: number; answers: string[] } | undefined;
  /** In its place for a form with `onlySame`: all that were tried, each with an ID of its own. */
  triedEach?: { id: string; since: number; answers: string[] }[];
  /** The ID of the record that this form was saved as before, if it says something else now. */
  savedAs?: string | null;
  busy?: boolean;
  problem?: FormProblem | null;
};

type Store = {
  all: ReadonlyMap<string, Draft>;
  /** What there is now, also for code that began before the last change. */
  latest: (key: string) => Draft;
  change: (key: string, some: Draft) => void;
  forget: (key: string) => void;
};

const NOTHING: Draft = {};
const DraftsContext = createContext<Store | null>(null);

/**
 * Keeps what someone typed while they look at other screens. It is about their health, so it is
 * only in the memory of the app. Never put it in the storage of the phone. `from` is where it stays if
 * the phone draws the app anew: see in-memory.ts. An answer of the API that comes later finds it there.
 */
export function Drafts({ from, children }: { from?: DraftBox; children: ReactNode }) {
  const [box] = useState(() => from ?? newDraftBox());
  const all = useSyncExternalStore(
    useCallback(
      (heard: () => void) => {
        box.heard.add(heard);
        return () => void box.heard.delete(heard);
      },
      [box],
    ),
    () => box.all,
  );

  const put = useCallback(
    (next: ReadonlyMap<string, Draft>) => {
      box.all = next;
      box.heard.forEach((heard) => heard());
    },
    [box],
  );
  const latest = useCallback((key: string) => box.all.get(key) ?? NOTHING, [box]);
  const change = useCallback(
    (key: string, some: Draft) => put(new Map(box.all).set(key, { ...box.all.get(key), ...some })),
    [box, put],
  );
  const forget = useCallback(
    (key: string) => {
      const rest = new Map(box.all);
      if (rest.delete(key)) put(rest);
    },
    [box, put],
  );

  const store = useMemo(() => ({ all, latest, change, forget }), [all, latest, change, forget]);
  return <DraftsContext value={store}>{children}</DraftsContext>;
}

export function useDrafts(): Store {
  const store = useContext(DraftsContext);
  if (!store) throw new Error("a form needs SignedInAs around it");
  return store;
}
