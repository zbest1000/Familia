import { t } from "@familia/copy";
import { Text } from "@familia/ui-mobile";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, AppState, Platform } from "react-native";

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

/** How long they still have to wait, each second anew. `onOver` comes once at its end. */
function useWait(tries: Tries, onOver: () => void): number {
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
  const now = useRef(onOver);
  now.current = onOver;
  const before = useRef(false);
  useEffect(() => {
    if (before.current && !isWaiting) now.current();
    before.current = isWaiting;
  }, [isWaiting]);
  return ms;
}

/** When the app goes to the back: what they typed is not for whoever opens it next. */
export function useWhenLeft(forget: () => void): void {
  const now = useRef(forget);
  now.current = forget;
  useEffect(() => {
    const phone = AppState.addEventListener("change", (state) => {
      if (state === "background") now.current();
    });
    return () => phone.remove();
  }, []);
}

/** How long the dots say nothing after an answer, in milliseconds. */
const QUIET_MS = 500;

/** What they enter. The digits are only in here until all are there, and nothing draws them. */
export function useDigits(onAll: (pin: string) => void, onFirst: () => void) {
  const typed = useRef("");
  const count = useRef(0);
  const [entered, setEntered] = useState(0);
  const [isQuiet, setQuiet] = useState(false);
  useEffect(() => {
    if (!isQuiet) return undefined;
    // Before the next digit, or that one would not be said.
    const timer = setTimeout(() => setQuiet(false), QUIET_MS);
    return () => clearTimeout(timer);
  }, [isQuiet]);
  const set = (next: string) => {
    typed.current = next;
    count.current = next.length;
    setEntered(next.length);
  };
  const clear = () => {
    setQuiet(true);
    set("");
  };
  /** They pressed something. An iPhone doesn't say by itself that the dots have changed. */
  const change = (next: string) => {
    set(next);
    // What comes of all of them says more, and both would talk at once.
    if (Platform.OS === "ios" && next.length < PIN_LENGTH) {
      announce(t("en", "phone.lock.entered", { count: next.length }));
    }
  };
  useWhenLeft(() => {
    // All of them are there, and it checks them. Then the answer empties the dots.
    if (count.current < PIN_LENGTH) clear();
  });
  return {
    clear,
    pad: {
      entered,
      isQuiet,
      onDigit: (digit: string) => {
        if (count.current >= PIN_LENGTH) return;
        if (count.current === 0) onFirst();
        change(typed.current + digit);
        if (count.current < PIN_LENGTH) return;
        const all = typed.current;
        // The dots stay full, and the digits go.
        typed.current = "";
        onAll(all);
      },
      onErase: () => change(typed.current.slice(0, -1)),
      onEraseAll: () => change(""),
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
  /** What they must know first. In the line while there is nothing else to say. */
  says?: string | null;
  check: (pin: string) => Promise<PinAnswer | Other>;
  /** What it says of an answer that isn't about the PIN. `pin`: only if it was right. */
  onAnswer?: (answer: PinAnswer | Other, pin: string) => string | undefined | void;
  quick?: PadQuick | undefined;
  card?: ReactNode;
  ways?: ReactNode;
  /** About how high `card` and `ways` are, for the height of the sky. */
  waysHigh?: number;
  isInPages?: boolean;
}) {
  const { quick, ...around } = frame;
  const tries = useTries();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** A wait has ended. The line says so until they begin. */
  const [isOver, setOver] = useState(false);
  const ms = useWait(tries, () => {
    setProblem(null);
    setOver(true);
    announce(t("en", "phone.lock.wait.over"));
  });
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
    () => {
      setProblem(null);
      setOver(false);
    },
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
        : isOver
          ? { text: t("en", "phone.lock.wait.over") }
          : says
            ? { text: says, is: "news" }
            : null;
  // It can come while the page is open already, and then only the eyes would notice.
  const news = line?.is === "news" ? line.text : null;
  const told = useRef<string | null>(null);
  useEffect(() => {
    if (news && news !== told.current) announce(news);
    told.current = news ?? told.current;
  }, [news]);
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
