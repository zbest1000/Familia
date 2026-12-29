import { APP_NAME, t } from "@familia/copy";
import { EmailAddress, SecondStepCode, SignInCode } from "@familia/domain";
import { codeProblem, secondStepProblem, type SessionTokens } from "@familia/sdk";
import { space } from "@familia/tokens";
import { LETTERS } from "@familia/ui-mobile";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, StyleSheet, TextInput, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, setSession } from "../lib/api";
import { openWebsite } from "../lib/website";
import { whyFailed, whyNotSent, whyRefused } from "../lib/why-failed";
import {
  Button,
  clockOver,
  Heading,
  Problem,
  Question,
  Said,
  Screen,
  Sky,
  skyPartAt,
  Text,
  TextField,
  useBack,
  useTimeOfDay,
  type SkyPart,
  type TimeOfDay,
} from "../ui";
import { fieldLook, useFocus } from "../ui/field-parts";
import { colors, corners, cursor, looks, MOST_WIDE } from "../ui/looks";
import { usePage } from "../ui/page";
import { useKeyboard, useScreenReader } from "../ui/phone";

type Mode = "email" | "code" | "secondStep";
/** `isField`: it is about what they typed, and not about the connection or our server. */
type Wrong = { text: string; isField: boolean };

const isComplete = (mode: Mode, code: string) =>
  (mode === "secondStep" ? SecondStepCode : SignInCode).safeParse(code).success;

export function SignInScreen() {
  const [mode, setMode] = useState<Mode>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<Wrong | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  /** Whether a code was wrong. Then only they say when the next one is complete. */
  const wasWrong = useRef(false);
  const isTyping = useKeyboard();
  const sky = useSky(isTyping);

  function startAgain() {
    wasWrong.current = false;
    setMode("email");
    setCode("");
    setChallengeId(null);
    setWrong(null);
    setSaid(null);
  }

  // From the code to the email. From there it leaves the app, as usual.
  useBack(() => {
    if (mode === "email") return false;
    if (!busy) startAgain();
    return true;
  });

  function tell(text: string, isField: boolean) {
    setWrong({ text, isField });
    if (mode !== "email") wasWrong.current = true;
    // A screen reader doesn't notice it by itself, nor the same one again. But when the field gets
    // the focus now, it is read with the field, and once is enough.
    const isReadWithField = isField && !TextInput.State.currentlyFocusedInput();
    if (!isReadWithField) AccessibilityInfo.announceForAccessibility(text);
  }

  const finish = (tokens: SessionTokens) =>
    setSession({
      userId: tokens.userId,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    });

  /** Runs one request. What was wrong before goes away meanwhile. */
  async function attempt(run: () => Promise<void>, explain: (err: unknown) => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setWrong(null);
    setSaid(null);
    try {
      await run();
    } catch (err) {
      await explain(err);
    } finally {
      setBusy(false);
    }
  }

  async function onStart(again = false) {
    if (!email || busy) return;
    // As the API would say it, without asking it.
    if (!EmailAddress.safeParse(email).success) return tell(t("en", "auth.checkEmail"), true);
    await attempt(
      async () => {
        const res = await api.startSignin(email);
        setChallengeId(res.challengeId);
        setCode("");
        wasWrong.current = false;
        setMode("code");
        if (again) setSaid(t("en", "phone.acct.code.newSent"));
      },
      async (err) =>
        tell(
          await whyNotSent(err, { again, otherwise: t("en", "auth.startFailed") }),
          !again && (await codeProblem(err)) === "refused",
        ),
    );
  }

  const onVerify = (entered: string) =>
    attempt(
      async () => {
        const res = await api.verifySignin({ challengeId: challengeId ?? "", code: entered });
        if (!("secondStep" in res)) return finish(res);
        setChallengeId(res.challengeId);
        setCode("");
        wasWrong.current = false;
        setMode("secondStep");
      },
      async (err) => {
        const problem = await codeProblem(err);
        tell(await whyRefused(err), problem === "wrong_code" || problem === "refused");
      },
    );

  const onSecondStep = (entered: string) =>
    attempt(
      async () => finish(await api.finishSignin({ challengeId: challengeId ?? "", code: entered })),
      async (err) => {
        const problem = await secondStepProblem(err, entered);
        const isOver = problem === "sign_in_again";
        if (isOver) startAgain();
        else setCode("");
        tell(
          whyFailed(err, t("en", `secondStep.problem.${problem}`)),
          !isOver && problem !== "unknown",
        );
      },
    );

  function send(entered: string) {
    if (!challengeId || !isComplete(mode, entered)) return;
    void (mode === "secondStep" ? onSecondStep(entered) : onVerify(entered));
  }

  function onCode(text: string) {
    // It stays as it was sent. The field is not turned off, because that closes the keyboard.
    if (busy) return;
    setCode(text);
    setWrong(null);
    // All of it at once is from the phone, or was copied. What is typed is only sent when they say
    // so, and so is one after something was wrong: then it may take another kind of code.
    if (code === "" && text.length > 1 && !wasWrong.current) send(text);
  }

  const button = (
    <Button
      {...(mode === "email"
        ? {
            label: t("en", "phone.signin.sendCode"),
            disabled: !email,
            onPress: () => void onStart(),
          }
        : {
            label: t("en", "phone.signin.verify"),
            disabled: !isComplete(mode, code),
            onPress: () => send(code),
          })}
      busy={busy}
    />
  );
  const problem = wrong?.isField ? wrong.text : null;

  return (
    <Screen
      is="alone"
      head="none"
      resetOn={mode}
      top={sky.picture}
      clockGround={sky.clockGround}
      onScroll={sky.onScroll}
      // While they type, it stands on the keyboard, also on a small phone with large text.
      foot={isTyping ? <AboveKeyboard>{button}</AboveKeyboard> : null}
    >
      <StatusBar style={sky.signs} />
      <Title mode={mode} email={email} />
      <View style={styles.form}>
        {mode === "email" ? (
          <TextField
            name="email"
            // Return sends it, and the keyboard stays for the code.
            next="email"
            returnKeyType="send"
            onSubmitEditing={() => void onStart()}
            label={t("en", "phone.signin.email")}
            value={email}
            onChange={(text) => {
              if (busy) return;
              setEmail(text);
              setWrong(null);
            }}
            problem={problem}
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect={false}
            keyboardType="email-address"
          />
        ) : (
          <CodeField
            // The title says it already. The other one can be of two kinds, so it is named.
            hidesLabel={mode === "code"}
            label={t("en", mode === "code" ? "phone.acct.code.label" : "auth.secondStep.label")}
            value={code}
            onChange={onCode}
            onReturn={() => send(code)}
            problem={problem}
          />
        )}
        <Problem text={wrong && !wrong.isField ? wrong.text : null} />
        <Said text={said} />
        {isTyping ? null : button}
        {mode === "email" ? null : (
          <View style={styles.ways}>
            {mode === "code" ? (
              <Button
                look="quiet"
                label={t("en", "phone.acct.code.new")}
                disabled={busy}
                onPress={() => void onStart(true)}
              />
            ) : null}
            <Button
              look="quiet"
              label={t("en", "phone.acct.code.otherEmail")}
              disabled={busy}
              onPress={startAgain}
            />
          </View>
        )}
      </View>
      {/* Also below the code: it never comes for someone who has no account yet. */}
      {mode === "secondStep" ? null : <SignUp />}
      <Follows mode={mode} isTyping={isTyping} wrong={wrong} />
    </Screen>
  );
}

/** As a `Foot`, but one that comes when the keyboard is there already. A `Foot` misses that. */
function AboveKeyboard({ children }: { children: ReactNode }) {
  return (
    <View style={styles.foot}>
      <View style={styles.footIn}>{children}</View>
    </View>
  );
}

function Title({ mode, email }: { mode: Mode; email: string }) {
  const [title, about] =
    mode === "email"
      ? [t("en", "phone.signin.title"), t("en", "phone.signin.intro")]
      : mode === "code"
        ? [t("en", "phone.acct.code.title"), t("en", "phone.acct.code.sentTo", { email })]
        : [t("en", "phone.acct.second.title"), t("en", "auth.secondStep.hint")];
  return (
    <View style={styles.title}>
      <Heading level={1} isGreeting>
        {title}
      </Heading>
      <Text emphasis="secondary">{about}</Text>
    </View>
  );
}

function SignUp() {
  return (
    <View style={styles.signUp}>
      <Button
        look="quiet"
        role="link"
        label={t("en", "phone.signin.signUp")}
        onPress={() => void openWebsite("/signup")}
      />
      <Text variant="bodySmall" emphasis="secondary">
        {t("en", "signup.onWebsite")}
      </Text>
    </View>
  );
}

/** The sizes for a code, the largest first. Those for many wrong guesses are longer than others. */
const SIZES = [
  { ...LETTERS.number, letterSpacing: 6 },
  { ...LETTERS.h1, letterSpacing: 4 },
  { ...LETTERS.h2, letterSpacing: 2 },
  { ...LETTERS.body, letterSpacing: 0 },
] as const;
/** How wide a letter is at most, as a part of its size. */
const WIDTH_OF_LETTER = 0.72;
/** Every code of eight digits fits into it, so that the letters don't change with each digit. */
const USUAL = 8;

/** The largest letters that a code has room for. */
export function sizeOfCode(length: number, width: number, fontScale: number) {
  const count = Math.max(length, USUAL);
  const fits = ({ fontSize, letterSpacing }: (typeof SIZES)[number]) =>
    count * (fontSize * fontScale * WIDTH_OF_LETTER + letterSpacing) <= width;
  return SIZES.find(fits) ?? SIZES[SIZES.length - 1];
}

/**
 * One wide field for a code. It never says how long a code is, and its keyboard has letters: there
 * are codes of digits and codes of both.
 */
function CodeField({
  label,
  hidesLabel,
  value,
  onChange,
  onReturn,
  problem,
}: {
  label: string;
  hidesLabel: boolean;
  value: string;
  onChange: (text: string) => void;
  onReturn: () => void;
  problem: string | null;
}) {
  const input = useRef<TextInput>(null);
  const { isFocused, ...focus } = useFocus();
  const { width, fontScale } = useWindowDimensions();
  // Without the sides of the page and of the field.
  const room = Math.min(width, MOST_WIDE) - 4 * space.s4;
  const { fontFamily, fontSize, letterSpacing } = sizeOfCode(value.length, room, fontScale);
  return (
    <Question {...{ label, hidesLabel, problem, input }} name="code">
      <TextInput
        {...cursor}
        {...focus}
        ref={input}
        accessibilityLabel={label}
        accessibilityHint={problem ?? undefined}
        value={value}
        onChangeText={onChange}
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        autoCapitalize="characters"
        autoCorrect={false}
        spellCheck={false}
        maxLength={60}
        returnKeyType="go"
        // The keyboard stays, in case it is wrong.
        submitBehavior="submit"
        onSubmitEditing={onReturn}
        style={[
          ...fieldLook({ focused: isFocused, wrong: !!problem, disabled: false }),
          styles.code,
          { fontFamily, fontSize, letterSpacing },
        ]}
      />
    </Question>
  );
}

/** From this height on, all of it fits above the keyboard, with the usual size of text. */
const HIGH_ENOUGH = 760;
/** How long the page needs to make room for the keyboard, in milliseconds. */
const MAKES_ROOM = 120;

/**
 * Goes along with what they do: the keyboard comes with the code, the field that is wrong gets it
 * back, and on a small phone or with large text the page moves up to the field.
 */
function Follows({
  mode,
  isTyping,
  wrong,
}: {
  mode: Mode;
  isTyping: boolean;
  wrong: Wrong | null;
}) {
  const { focusField, showField } = usePage();
  const { height, fontScale } = useWindowDimensions();
  const isHeard = useScreenReader();
  const name = mode === "email" ? "email" : "code";
  const isLow = height < HIGH_ENOUGH * Math.max(1, fontScale);

  useEffect(() => {
    // Whoever listens begins at the title, which says that this is another step.
    if (mode !== "email" && !isHeard) focusField("code");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, for each new step
  }, [mode]);
  useEffect(() => {
    if (wrong?.isField) focusField(name);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, each time that it is wrong
  }, [wrong]);
  useEffect(() => {
    if (!isTyping || !isLow) return undefined;
    const wait = setTimeout(() => showField(name, ""), MAKES_ROOM);
    return () => clearTimeout(wait);
  }, [isTyping, isLow, name, wrong, showField]);
  return null;
}

/** How high the sky is, below the clock of the phone. */
const HIGH = 200;
/** And while they type. */
const LOW = 96;
/** The sky has room for more words below than the name of the app needs. */
const LESS_BELOW = space.s4;

/**
 * The sky of this hour. It is cut at its upper end, and the keyboard pushes it up further, so that
 * only its hills and the name are left.
 */
function useSky(isLow: boolean) {
  const time = useTimeOfDay();
  const { top } = useSafeAreaInsets();
  const [height, setHeight] = useState(0);
  const scrolled = useRef(0);
  const [part, setPart] = useState<SkyPart>("picture");

  const shown = (isLow ? LOW : HIGH) + top;
  const partNow = () => {
    const hidden = Math.max(0, height - shown);
    return skyPartAt(scrolled.current + hidden, height, top);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `partNow` is made of these
  useEffect(() => setPart(partNow()), [isLow, height, top]);

  const { signs, ground } = clockOver(time, part);
  return {
    signs,
    clockGround: ground,
    onScroll: (y: number) => {
      scrolled.current = y;
      setPart(partNow());
    },
    picture: <Picture time={time} height={shown} onHeight={(all) => setHeight(all - LESS_BELOW)} />,
  };
}

function Picture({
  time,
  height,
  onHeight,
}: {
  time: TimeOfDay;
  /** How much of it is seen: its lower end. */
  height: number;
  onHeight: (height: number) => void;
}) {
  return (
    <View style={[styles.sky, { height }]}>
      <View style={styles.lowerEnd}>
        <Sky time={time} onHeight={onHeight}>
          <Text variant="h2" style={looks.light}>
            {APP_NAME}
          </Text>
        </Sky>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { gap: space.s2, paddingTop: space.s2 },
  form: { gap: space.s4, paddingTop: space.s1 },
  code: { minHeight: 72 },
  ways: { flexDirection: "row", flexWrap: "wrap", columnGap: space.s6 },
  foot: {
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
    backgroundColor: colors.page,
    paddingVertical: space.s3,
    paddingHorizontal: space.s4,
  },
  footIn: { width: "100%", maxWidth: MOST_WIDE - 2 * space.s4, alignSelf: "center" },
  signUp: { paddingTop: space.s4 },
  sky: {
    overflow: "hidden",
    borderBottomLeftRadius: corners.sheet,
    borderBottomRightRadius: corners.sheet,
  },
  lowerEnd: { position: "absolute", left: 0, right: 0, bottom: -LESS_BELOW },
});
