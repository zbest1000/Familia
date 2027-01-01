import { t } from "@familia/copy";
import { Text } from "@familia/ui-mobile";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, AppState } from "react-native";

import { useTries, waitNow, type PinAnswer } from "../../lib/lock/lock";
import { PIN_LENGTH } from "../../lib/lock/pin";
import { MOST_TRIES, type Tries } from "../../lib/lock/waits";

import { LockFrame, type Line } from "./LockFrame";

import type { Pad, PadQuick } from "./PinPad";

/** From this count on they hear how many are left. Before, it would only worry who mistyped. */
const TELLS_FROM = 7;

/** How much higher that is than the room that is kept for one line more. */
const LEFT_HIGH = 32;

const SECOND = 1000;
const MINUTE = 60;

/** Rounded up, so that it is never too early. */
export function waitInWords(ms: number): string {
  const seconds = Math.ceil(ms / SECOND);
  if (seconds === 1) return t("en", "phone.lock.wait.second");
  if (seconds < MINUTE) return t("en", "phone.lock.wait.seconds", { count: seconds });
  const minutes = Math.ceil(seconds / MINUTE);
  if (minutes === 1) return t("en", "phone.lock.wait.minute");
  if (minutes < MINUTE) return t("en", "phone.lock.wait.minutes", { count: minutes });
  return t("en", "phone.lock.wait.hour");
}

function leftInWords({ count }: Tries): string | null {
  const left = MOST_TRIES - count;
  if (count < TELLS_FROM || left < 1) return null;
  return left === 1 ? t("en", "phone.lock.left.one") : t("en", "phone.lock.left", { count: left });
}

const announce = (...words: (string | null)[]): void =>
  AccessibilityInfo.announceForAccessibility(words.filter(Boolean).join(" "));

/** How long they still have to wait, each second anew. Its end is said once. */
function useWait(tries: Tries): number {
  const [, drawAgain] = useState(0);
  const ms = waitNow(tries);
  const isWaiting = ms > 0;
  useEffect(() => {
    if (!isWaiting) return undefined;
    const look = () => drawAgain((count) => count + 1);
    const timer = setInterval(look, SECOND);
    // No timer runs while the app is at the back.
    const front = AppState.addEventListener("change", look);
    return () => {
      clearInterval(timer);
      front.remove();
    };
  }, [isWaiting]);
  const before = useRef(false);
  useEffect(() => {
    if (before.current && !isWaiting) announce(t("en", "phone.lock.wait.over"));
    before.current = isWaiting;
  }, [isWaiting]);
  return ms;
}

/** What they enter. The digits are only in here, and nothing draws them. */
export function useDigits(onAll: (pin: string) => void, onFirst: () => void) {
  const typed = useRef("");
  const [entered, setEntered] = useState(0);
  const set = (next: string) => {
    typed.current = next;
    setEntered(next.length);
  };
  return {
    clear: () => set(""),
    pad: {
      entered,
      onDigit: (digit: string) => {
        // All of them are there, and it checks them.
        if (typed.current.length >= PIN_LENGTH) return;
        if (typed.current === "") onFirst();
        set(typed.current + digit);
        if (typed.current.length === PIN_LENGTH) onAll(typed.current);
      },
      onErase: () => set(typed.current.slice(0, -1)),
      onEraseAll: () => set(""),
    } satisfies Partial<Pad>,
  };
}

/**
 * Asks for the PIN that they have, with everything that can come of it: wrong, a wait, and how many
 * are left. The lock page, and the pages in Me that need it first.
 */
export function AskPin<Other extends { is: string } = never>({
  title,
  says = null,
  check,
  onAnswer,
  ...frame
}: {
  title: string;
  /** In the line while there is nothing else to say. */
  says?: Line | null;
  check: (pin: string) => Promise<PinAnswer | Other>;
  /** What it says of an answer that isn't about the PIN. `pin`: only if it was right. */
  onAnswer?: (answer: PinAnswer | Other, pin: string) => string | undefined | void;
  quick?: PadQuick | undefined;
  ways?: ReactNode;
  /** About how high `ways` are, for the height of the sky. */
  waysHigh?: number;
  isInPages?: boolean;
}) {
  const { quick, ...around } = frame;
  const tries = useTries();
  const ms = useWait(tries);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const isWrong = problem === t("en", "phone.lock.wrong");

  async function onAll(pin: string) {
    setBusy(true);
    const answer = await check(pin);
    setBusy(false);
    clear();
    const other = onAnswer?.(answer, pin);
    if (other) return tell(other);
    if (answer.is === "cantCheck") return tell(t("en", "phone.lock.cantCheck"));
    if (answer.is !== "wrong") return;
    const { tries: now } = answer as Extract<PinAnswer, { is: "wrong" }>;
    setProblem(t("en", "phone.lock.wrong"));
    const wait = waitNow(now);
    if (wait === 0) announce(t("en", "phone.lock.wrong"));
    else announce(t("en", "phone.lock.wrong.only"), waitInWords(wait), leftInWords(now));
  }
  function tell(text: string) {
    setProblem(text);
    announce(text);
  }
  const { clear, pad } = useDigits(
    (pin) => void onAll(pin),
    () => setProblem(null),
  );

  // One that runs already when the page comes.
  const first = useRef(ms);
  useEffect(() => {
    if (first.current > 0) announce(waitInWords(first.current));
  }, []);

  const isOff = ms > 0;
  const only = isWrong ? `${t("en", "phone.lock.wrong.only")} ` : "";
  const line: Line | null = busy
    ? { text: t("en", "phone.lock.checking") }
    : isOff
      ? { text: `${only}${waitInWords(ms)}`, is: "wait" }
      : problem
        ? { text: problem, is: "problem" }
        : says;
  const left = leftInWords(tries);
  return (
    <LockFrame
      {...around}
      waysHigh={(around.waysHigh ?? 0) + (left ? LEFT_HIGH : 0)}
      title={title}
      isLineShort={left !== null}
      line={line}
      more={left ? <Text style={{ alignSelf: "center", textAlign: "center" }}>{left}</Text> : null}
      pad={{ ...pad, quick, isOff, isBusy: busy }}
    />
  );
}
