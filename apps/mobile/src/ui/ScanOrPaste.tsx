import { t, type CopyKey } from "@familia/copy";
import { space } from "@familia/tokens";
import { Text } from "@familia/ui-mobile";
import { useIsFocused } from "@react-navigation/native";
import { Camera, CameraView } from "expo-camera";
import { File } from "expo-file-system";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, AppState, Linking, Platform, StyleSheet, View } from "react-native";

import { errand } from "../lib/lock/away";
import { readLink, whyNoLink, type LinkPath } from "../lib/our-link";
import { readCode } from "../lib/read-code";
import { useHere } from "../lib/use-here";
import { throwAway, throwAwayPictures } from "../records/picked";

import { Button } from "./Button";
import { IntoView } from "./IntoView";
import { colors, corners } from "./looks";
import { usePage } from "./page";
import { Problem } from "./states";
import { TextField } from "./TextField";

const FIELD = "link";
/** What the field is called, by what the link is for. */
const PASTE = {
  "/join": "join.paste",
  "/guardian": "phone.teen.paste",
} as const satisfies Record<LinkPath, CopyKey>;

type Why = { text: string; isRefused?: boolean; isQuiet?: boolean };
const because = (key: CopyKey, more: Partial<Why> = {}): Why => ({ text: t("en", key), ...more });

/**
 * A link of ours, from a code that they point the camera at or from a field. `onToken` gets only the
 * secret in it. Nothing of any other text is opened, kept or repeated, and no picture is kept or sent.
 * The camera is off until they press the button, and whenever nobody looks at this page.
 * Not in `index.ts`: whatever draws a button would bring the camera and the session along.
 */
export function ScanOrPaste({
  path,
  onToken,
}: {
  path: LinkPath;
  onToken: (token: string) => void;
}) {
  const isHere = useHere();
  const isFocused = useIsFocused();
  const { showField } = usePage();
  const [isScanning, setScanning] = useState(false);
  const [asking, setAsking] = useState(false);
  const [why, setWhy] = useState<Why | null>(null);
  const [link, setLink] = useState("");
  const [wrong, setWrong] = useState<string | null>(null);

  const stop = useCallback((because: Why | null) => {
    setScanning(false);
    setWhy(because);
    if (because) AccessibilityInfo.announceForAccessibility(because.text);
  }, []);

  // Also when the app locks: it only does that after it was away, or on another page.
  useEffect(() => {
    if (!isScanning) return undefined;
    const front = AppState.addEventListener("change", (state) => {
      if (state !== "active") stop(because("join.cameraStopped", { isQuiet: true }));
    });
    return () => front.remove();
  }, [isScanning, stop]);
  useEffect(() => {
    if (!isFocused) setScanning(false);
  }, [isFocused]);

  async function start() {
    setWhy(null);
    setWrong(null);
    setAsking(true);
    try {
      const { granted } = await errand(() => Camera.requestCameraPermissionsAsync());
      if (!isHere()) return;
      if (granted) setScanning(true);
      else stop(because("phone.join.cameraRefused", { isRefused: true }));
    } catch {
      if (isHere()) stop(because("join.cameraFailed"));
    } finally {
      if (isHere()) setAsking(false);
    }
  }

  const onText = useCallback(
    (text: string) => {
      const found = readLink(text, path);
      if ("problem" in found) return stop({ text: whyNoLink(found.problem, path) });
      stop(null);
      onToken(found.token);
    },
    [path, onToken, stop],
  );
  const onFail = useCallback(() => stop(because("join.cameraFailed")), [stop]);

  function onPaste() {
    const found = readLink(link, path);
    if ("token" in found) {
      setLink("");
      stop(null);
      return onToken(found.token);
    }
    const message = whyNoLink(found.problem, path);
    setWrong(message);
    showField(FIELD, message);
  }

  return (
    <View style={styles.parts}>
      <View style={styles.part}>
        {isScanning && isFocused ? (
          <Scanning onText={onText} onFail={onFail} onStop={() => stop(null)} />
        ) : (
          <Button label={t("en", "join.scan")} busy={asking} onPress={() => void start()} />
        )}
        {why ? (
          <>
            <Problem text={why.text} isUnsure={why.isQuiet ?? false} />
            {why.isRefused ? (
              <Button
                look="second"
                label={t("en", "reminders.phone.off.open")}
                onPress={() => void Linking.openSettings().catch(() => undefined)}
              />
            ) : null}
          </>
        ) : null}
      </View>
      <View style={styles.or}>
        <View style={styles.line} />
        <Text emphasis="secondary">{t("en", "phone.join.or")}</Text>
        <View style={styles.line} />
      </View>
      <View style={styles.part}>
        <TextField
          name={FIELD}
          // eslint-disable-next-line security/detect-object-injection -- one of two names
          label={t("en", PASTE[path])}
          hint={t("en", "phone.join.pasteHint")}
          value={link}
          onChange={(text) => {
            setLink(text);
            setWrong(null);
          }}
          problem={wrong}
          inputMode="url"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          onSubmitEditing={onPaste}
        />
        <Button look="second" label={t("en", "join.openLink")} onPress={onPaste} />
      </View>
    </View>
  );
}

type Seen = { onText: (text: string) => void; onFail: () => void };

/** After this, whoever holds the phone would think that it doesn't work. */
const LONG_MS = 8000;

function Scanning({ onStop, ...seen }: Seen & { onStop: () => void }) {
  const [isSlow, setSlow] = useState(false);
  useEffect(() => {
    const wait = setTimeout(() => setSlow(true), LONG_MS);
    return () => clearTimeout(wait);
  }, []);
  const says = t("en", isSlow ? "phone.join.nothingYet" : "join.scanning");
  useEffect(() => AccessibilityInfo.announceForAccessibility(says), [says]);
  return (
    <IntoView>
      <View style={styles.part}>
        {/* What is in it, nobody can say. The line below it tells them what to do. */}
        <View
          style={styles.picture}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {Platform.OS === "android" ? <PicturesOfAndroid {...seen} /> : <EyeOfIphone {...seen} />}
          <View pointerEvents="none" style={styles.around}>
            <View style={styles.frame} />
          </View>
        </View>
        <Text>{says}</Text>
        <Button look="second" label={t("en", "join.closeCamera")} onPress={onStop} />
      </View>
    </IntoView>
  );
}

/** The camera of an iPhone finds codes itself. */
function EyeOfIphone({ onText, onFail }: Seen) {
  const isFound = useRef(false);
  return (
    <CameraView
      style={StyleSheet.absoluteFill}
      barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
      onBarcodeScanned={({ data }) => {
        // It says the same code many times in a second.
        if (isFound.current) return;
        isFound.current = true;
        onText(data);
      }}
      onMountError={onFail}
    />
  );
}

/** At least so long from one picture to the next, in milliseconds. */
const PAUSE = 400;
/** Small, so that a phone reads it in less than a second. */
const SIZE = "640x480";
/** So many pictures in a row can't be taken or read: then it is not only one that went wrong. */
const MOST_FAILED = 3;

/**
 * On Android the app takes a small picture, looks for a code in it and deletes it, one after the other.
 * If a phone is slow, it waits as long as it worked, so that it can still be used.
 */
function PicturesOfAndroid({ onText, onFail }: Seen) {
  const view = useRef<CameraView>(null);
  const [isReady, setReady] = useState(false);
  useEffect(() => {
    if (!isReady) return undefined;
    let isOn = true;
    let next: ReturnType<typeof setTimeout> | undefined;
    async function look(): Promise<string | null> {
      const taken = await view.current?.takePictureAsync({ quality: 0.5, shutterSound: false });
      if (!taken) return null;
      try {
        // They may have stopped it meanwhile. Then nobody looks at it any more.
        return isOn ? await readCode(await new File(taken.uri).bytes()) : null;
      } finally {
        throwAway(taken);
      }
    }
    async function lookAgain(failed = 0): Promise<void> {
      const began = Date.now();
      const text = await look().catch((err: unknown) => (err instanceof Error ? err : null));
      if (!isOn) return throwAwayPictures();
      const fails = text instanceof Error ? failed + 1 : 0;
      if (fails === MOST_FAILED) return onFail();
      if (typeof text === "string") return onText(text);
      next = setTimeout(() => void lookAgain(fails), Math.max(PAUSE, Date.now() - began));
    }
    void lookAgain();
    return () => {
      isOn = false;
      clearTimeout(next);
      throwAwayPictures();
    };
  }, [isReady, onText, onFail]);
  return (
    <CameraView
      ref={view}
      style={StyleSheet.absoluteFill}
      pictureSize={SIZE}
      animateShutter={false}
      onCameraReady={() => setReady(true)}
      onMountError={onFail}
    />
  );
}

const styles = StyleSheet.create({
  parts: { gap: space.s6 },
  part: { gap: space.s3 },
  or: { flexDirection: "row", alignItems: "center", gap: space.s3 },
  line: { flex: 1, height: 1, backgroundColor: colors.hairline },
  picture: {
    width: "100%",
    aspectRatio: 1,
    borderRadius: corners.answer,
    overflow: "hidden",
    backgroundColor: colors.text,
  },
  around: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  frame: {
    width: "64%",
    aspectRatio: 1,
    borderRadius: corners.answer,
    borderWidth: 3,
    borderColor: colors.page,
  },
});
