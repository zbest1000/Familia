import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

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
 * only in the memory of the app. Never put it in the storage of the phone.
 */
export function Drafts({ children }: { children: ReactNode }) {
  const [all, setAll] = useState<ReadonlyMap<string, Draft>>(new Map());
  const now = useRef(all);

  const put = useCallback((next: ReadonlyMap<string, Draft>) => {
    now.current = next;
    setAll(next);
  }, []);
  const latest = useCallback((key: string) => now.current.get(key) ?? NOTHING, []);
  const change = useCallback(
    (key: string, some: Draft) =>
      put(new Map(now.current).set(key, { ...now.current.get(key), ...some })),
    [put],
  );
  const forget = useCallback(
    (key: string) => {
      const rest = new Map(now.current);
      if (rest.delete(key)) put(rest);
    },
    [put],
  );

  const store = useMemo(() => ({ all, latest, change, forget }), [all, latest, change, forget]);
  return <DraftsContext value={store}>{children}</DraftsContext>;
}

export function useDrafts(): Store {
  const store = useContext(DraftsContext);
  if (!store) throw new Error("a form needs SignedInAs around it");
  return store;
}
