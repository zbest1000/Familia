import { t } from "@familia/copy";
import { isNotFound, mayHaveWorked } from "@familia/sdk";
import { useState } from "react";

import { whyFailed } from "../../../lib/why-failed";

import { say } from "./use-page";

export type Asking = {
  /** Sends it. May throw. */
  send: () => Promise<unknown>;
  /** Looks whether it is done, for when no answer came. May throw. */
  isDone: () => Promise<boolean>;
  /** What the screen does once it is done. */
  onDone: () => Promise<void> | void;
  /** Loads the page again. For when they close the sheet and nobody knows whether it is done. */
  reload?: () => Promise<void>;
  /** What to say if it was refused. */
  failed: string;
  /** What to say if nobody knows, and if it was not done yet when they looked again. */
  unsure?: string;
  notYet?: string;
};

/** For what is deleted: gone already is what they asked for. */
export function goneIsFine(err: unknown): void {
  if (!isNotFound(err)) throw err;
}

/**
 * What goes on in a sheet that asks first. If no answer came, it doesn't say that it failed: it
 * may be done. Then they can look again, or send it once more.
 */
export function useAsk({
  send,
  isDone,
  onDone,
  reload,
  failed,
  unsure = t("en", "journal.delete.unsure"),
  notYet = t("en", "journal.delete.notYet"),
}: Asking) {
  const [isOpen, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [isUnsure, setUnsure] = useState(false);
  const [isStillThere, setStillThere] = useState(false);

  /** `work` says whether it is done. */
  async function run(work: () => Promise<boolean>, otherwise: (err: unknown) => string) {
    setBusy(true);
    setProblem(null);
    try {
      if (await work()) {
        await onDone();
        setOpen(false);
      } else {
        setProblem(say(notYet));
        setStillThere(true);
      }
    } catch (err) {
      setStillThere(false);
      setProblem(say(otherwise(err)));
    }
    setBusy(false);
  }

  function ask(isAsking: boolean) {
    setOpen(isAsking);
    setProblem(null);
    setUnsure(false);
    setStillThere(false);
  }

  return {
    isOpen,
    busy,
    problem,
    open: () => ask(true),
    close: () => {
      ask(false);
      // It may be gone, so the page can't go on as if it were there. Without a connection it says
      // that what it shows may be old.
      if (isUnsure) void reload?.();
    },
    yes: () =>
      void run(
        async () => {
          await send();
          return true;
        },
        (err) => {
          const mayBeDone = mayHaveWorked(err);
          setUnsure(mayBeDone);
          return mayBeDone ? unsure : whyFailed(err, failed);
        },
      ),
    again: isUnsure
      ? {
          label: t("en", "record.lookAgain"),
          isStillThere,
          onPress: () => void run(isDone, (err) => whyFailed(err, unsure)),
        }
      : undefined,
  };
}
