import { APP_NAME, t } from "@familia/copy";
import { EmailAddress, SecondStepCode, SignInCode } from "@familia/domain";
import { codeProblem, secondStepProblem, type SessionTokens } from "@familia/sdk";
import { space } from "@familia/tokens";
import { LETTERS } from "@familia/ui-mobile";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, setSession } from "../lib/api";
import { CodeField, sayWrong, SentTo } from "../lib/me/code-field";
import { failureOf, looksLike, type Failure } from "../lib/me/no-answer";
import { openWebsite } from "../lib/website";
import { whyFailed, whyNotSent, whyRefused } from "../lib/why-failed";
import {
  Button,
  Foot,
  Heading,
  Problem,
  Said,
  Screen,
  Sky,
  SKY_HEIGHT,
  Text,
  TextField,
  useBack,
  useClockOverSky,
  useGrown,
  useKeyboard,
  useLargeText,
  usePage,
  useScreenReader,
  useTimeOfDay,
} from "../ui";
import { corners, looks } from "../ui/looks";

type Mode = "email" | "code" | "secondStep";
/** `field`: it is about what they typed, and not about the connection or our server. */
type Wrong = { text: string; is: "field" | Failure };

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
  const { height, fontScale } = useWindowDimensions();
  const isLarge = useLargeText();
  /** The page moves up to the field then, and its title is out of sight. */
  const isMoved = isTyping && height < highEnough(fontScale);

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

  function tell(text: string, is: Wrong["is"]) {
    setWrong({ text, is });
    if (mode !== "email") wasWrong.current = true;
    // A screen reader doesn't notice it by itself, nor the same one again.
    if (is === "field") sayWrong(text);
    else AccessibilityInfo.announceForAccessibility(text);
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
    if (!EmailAddress.safeParse(email).success) return tell(t("en", "auth.checkEmail"), "field");
    await attempt(
      async () => {
        const res = await api.startSignin(email);
        setChallengeId(res.challengeId);
        setCode("");
        wasWrong.current = false;
        setMode("code");
        if (again) setSaid(t("en", "phone.acct.code.newSent"));
      },
      async (err) => {
        const failure = failureOf(err);
        const otherwise = failure === "offline" ? "phone.acct.noServer" : "auth.startFailed";
        const isEmail = !again && (await codeProblem(err)) === "refused";
        tell(
          await whyNotSent(err, { again, otherwise: t("en", otherwise) }),
          isEmail ? "field" : failure,
        );
      },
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
        const isCode = problem === "wrong_code" || problem === "refused";
        tell(await whyRefused(err), isCode ? "field" : failureOf(err));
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
          isOver || problem === "unknown" ? failureOf(err) : "field",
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
  const problem = wrong?.is === "field" ? wrong.text : null;
  const failure =
    wrong && wrong.is !== "field" ? <Problem text={wrong.text} {...looksLike(wrong.is)} /> : null;
  // It stands above the button, wherever that is. Only with large text it would leave no room for the
  // field there.
  const isFailureInFoot = isTyping && !isLarge;

  return (
    <Screen
      is="alone"
      head="none"
      resetOn={mode}
      top={sky.picture}
      clockGround={sky.clockGround}
      onScroll={sky.onScroll}
      // While they type, it stands on the keyboard, also on a small phone with large text.
      foot={
        isTyping ? (
          <Foot>
            {isFailureInFoot ? failure : null}
            {button}
          </Foot>
        ) : null
      }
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
            // The title says it already, as long as it is seen. The other one can be of two kinds, so
            // it is always named.
            hidesLabel={mode === "code" && !isMoved}
            label={t("en", mode === "code" ? "phone.acct.code.label" : "auth.secondStep.label")}
            value={code}
            onChange={onCode}
            onReturn={() => send(code)}
            problem={problem}
          />
        )}
        <Said text={said} />
        {isFailureInFoot ? null : failure}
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
      <Follows mode={mode} isMoved={isMoved} wrong={wrong} />
    </Screen>
  );
}

function Title({ mode, email }: { mode: Mode; email: string }) {
  const title = {
    email: "phone.signin.title",
    code: "phone.acct.code.title",
    secondStep: "phone.acct.second.title",
  } as const;
  return (
    <View style={styles.title}>
      <Heading level={1} isGreeting>
        {/* eslint-disable-next-line security/detect-object-injection -- one of three names */}
        {t("en", title[mode])}
      </Heading>
      {mode === "code" ? (
        <SentTo words={t("en", "phone.acct.code.sentTo")} email={email} />
      ) : (
        <Text emphasis="secondary">
          {t("en", mode === "email" ? "phone.signin.intro" : "auth.secondStep.hint")}
        </Text>
      )}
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

/**
 * From this height on, the page stays where it is while they type, with a low sky and the name of the
 * app. The sky, the title, the field and the button need about 430 dp, and a keyboard 260 to 300.
 *
 * Heights of phones, in dp: iPhone SE 667, 8 Plus 736, 13 mini 812, 16 874. Samsung Galaxy S22 to S25
 * 780, and most others from 800 on. Android may leave out its bars, up to 24 and 48 dp, so a Galaxy S23
 * says 708 to 780. If a little doesn't fit, such as what is wrong, the page moves by just that much.
 */
const HIGH_ENOUGH = 700;
/** How much higher the words on it are if they are twice as large. The keyboard stays as it is. */
const WORDS_GROW = 240;
const highEnough = (fontScale: number): number =>
  HIGH_ENOUGH + WORDS_GROW * Math.max(0, fontScale - 1);
/** How long the page needs to make room for the keyboard, in milliseconds. */
const MAKES_ROOM = 120;

/**
 * Goes along with what they do: the keyboard comes with the code, the field that is wrong gets it
 * back, and on a small phone or with large text the page moves up to the field.
 */
function Follows({ mode, isMoved, wrong }: { mode: Mode; isMoved: boolean; wrong: Wrong | null }) {
  const { focusField, showField } = usePage();
  const isHeard = useScreenReader();
  const name = mode === "email" ? "email" : "code";

  useEffect(() => {
    // Whoever listens begins at the title, which says that this is another step.
    if (mode !== "email" && !isHeard) focusField("code");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, for each new step
  }, [mode]);
  useEffect(() => {
    if (wrong?.is === "field") focusField(name);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, each time that it is wrong
  }, [wrong]);
  useEffect(() => {
    if (!isMoved) return undefined;
    const wait = setTimeout(() => showField(name, ""), MAKES_ROOM);
    return () => clearTimeout(wait);
  }, [isMoved, name, wrong, showField]);
  return null;
}

/** How high the sky is, below the clock of the phone. */
const HIGH = SKY_HEIGHT;
/** And while they type. */
const LOW = 96;
/** The room below the name of the app. */
const BELOW_NAME = space.s4;
/** Any lower, and nothing of the picture could be told. */
const LOWEST_PICTURE = 48;

/** The sky has room for more words below than the name of the app needs: this much is cut away. */
const lessBelow = (isLow: boolean) => (isLow ? space.s5 : space.s7) - BELOW_NAME;

/**
 * The sky of this hour. While they type it is drawn smaller, all of it, with its sun, and not cut to
 * the tops of its hills.
 */
function useSky(isLow: boolean) {
  const time = useTimeOfDay();
  const { top } = useSafeAreaInsets();
  const grown = useGrown();
  const [all, setAll] = useState(0);
  const scrolled = useRef(0);

  const shown = (isLow ? LOW : HIGH) + top;
  const name = grown(LETTERS.h2.lineHeight) + BELOW_NAME;
  const picture = isLow ? Math.max(LOWEST_PICTURE, Math.round(LOW - name)) : SKY_HEIGHT;
  const height = Math.max(0, all - lessBelow(isLow));
  const { signs, ground, moved } = useClockOverSky(time, picture);
  /** Its upper part is cut away. */
  const hidden = Math.max(0, height - shown);
  // The same, but known before anything is drawn, so that the sun doesn't jump.
  const cut = Math.max(0, picture + name - (isLow ? LOW : HIGH));
  useEffect(() => moved(scrolled.current + hidden, height), [moved, hidden, height]);

  return {
    signs,
    clockGround: ground,
    onScroll: (y: number) => {
      scrolled.current = y;
      moved(y + hidden, height);
    },
    picture: (
      <View style={[styles.sky, { height: shown }]}>
        {/* At its lower end, so that the name is there with any size of text. */}
        <View style={[styles.lowerEnd, { bottom: -lessBelow(isLow) }]}>
          <Sky time={time} height={picture} cut={cut} onHeight={setAll}>
            <Text variant="h2" style={looks.light}>
              {APP_NAME}
            </Text>
          </Sky>
        </View>
      </View>
    ),
  };
}

const styles = StyleSheet.create({
  title: { gap: space.s2, paddingTop: space.s2 },
  form: { gap: space.s4, paddingTop: space.s1 },
  ways: { flexDirection: "row", flexWrap: "wrap", columnGap: space.s6 },
  signUp: { paddingTop: space.s4 },
  sky: {
    overflow: "hidden",
    borderBottomLeftRadius: corners.sheet,
    borderBottomRightRadius: corners.sheet,
  },
  lowerEnd: { position: "absolute", left: 0, right: 0 },
});
