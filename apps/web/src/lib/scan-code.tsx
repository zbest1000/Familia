"use client";

import { type CopyKey, t } from "@familia/copy";
import { Text } from "@familia/ui-web";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";

import { MAIN_BUTTON, SECOND_BUTTON } from "@/lib/buttons";
import { Field, type FieldProblem, goToProblem } from "@/lib/field";
import { readJoinLink, whyNoJoinLink } from "@/lib/join-link";
import { useRefocus } from "@/lib/refocus";

import type Reader from "jsqr";

/** The pause between two looks at the picture. Less would only make the phone warm. */
const PAUSE_MS = 150;
/** On a slow phone it is longer, so that looking never takes more than a third of its time. */
const PAUSE_PER_LOOK = 2;
/** A code that fills a third of the picture can be read at this size. */
const LONGEST_SIDE = 800;

const FIELD = "join-link";

/**
 * Finds a link to join a family: with the camera, or pasted. `onLink` gets its token.
 *
 * The camera starts only when someone presses the button. Its pictures are read here in the
 * page and go nowhere. It stops when a code is found, when it is closed, and when the page is
 * hidden or left.
 *
 * Only pages that next.config.mjs allows the camera may use this, and people must come to
 * them by loading a new page: the browser keeps the rule of the page that it loaded.
 */
export function ScanCode({ onLink }: { onLink: (token: string) => void }) {
  const [scanning, setScanning] = useState(false);
  const [problem, setProblem] = useState<CopyKey | null>(null);
  const [link, setLink] = useState("");
  const [wrong, setWrong] = useState<FieldProblem | null>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  function start() {
    setProblem(null);
    setWrong(null);
    setScanning(true);
    refocus();
  }

  const stop = useCallback(
    (why: CopyKey | null) => {
      setScanning(false);
      setProblem(why);
      refocus();
    },
    [refocus],
  );

  const onText = useCallback(
    (text: string) => {
      const token = readJoinLink(text);
      if (token) onLink(token);
      else stop(whyNoJoinLink(text));
    },
    [onLink, stop],
  );

  function onPaste(e: FormEvent) {
    e.preventDefault();
    const token = readJoinLink(link);
    if (token) return onLink(token);
    const message = t("en", link.trim() ? whyNoJoinLink(link) : "join.noLink");
    setWrong({ id: FIELD, message });
    goToProblem({ id: FIELD, message });
  }

  return (
    <div ref={area} className="space-y-6">
      <div>
        {scanning ? (
          <Camera onText={onText} onStop={stop} />
        ) : (
          <button type="button" data-focus onClick={start} className={MAIN_BUTTON}>
            {t("en", "join.scan")}
          </button>
        )}
        {problem ? (
          <Text role="alert" emphasis="error" className="mt-3 text-sm">
            {t("en", problem)}
          </Text>
        ) : null}
      </div>
      {/* The field has no name, so the browser could never put it into an address. */}
      <form noValidate onSubmit={onPaste} className="flex flex-col items-start gap-3">
        <div className="w-full">
          <Field
            id={FIELD}
            label={t("en", "join.paste")}
            value={link}
            onChange={(text) => {
              setLink(text);
              setWrong(null);
            }}
            problem={wrong}
            inputMode="url"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
        </div>
        <button type="submit" className={SECOND_BUTTON}>
          {t("en", "join.openLink")}
        </button>
      </form>
    </div>
  );
}

/** Works from when it is on the page until it is gone. */
function Camera({
  onText,
  onStop,
}: {
  onText: (text: string) => void;
  /** With what went wrong, if anything did. */
  onStop: (why: CopyKey | null) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [isOn, setIsOn] = useState(false);

  useEffect(() => {
    const screen = video.current;
    if (!screen) return;
    let over = false;
    let stream: MediaStream | null = null;
    let next = 0;

    const turnOff = () => {
      over = true;
      window.clearTimeout(next);
      for (const track of stream?.getTracks() ?? []) track.stop();
      screen.srcObject = null;
    };
    const stopWith = (why: CopyKey | null) => {
      if (over) return;
      turnOff();
      onStop(why);
    };

    const scan = async () => {
      // Both at once: the browser asks the person while the reader is being loaded.
      const opened = openCamera().then((camera) => {
        // Closed, or the reader failed to load, while the browser was asking.
        if (over) camera.getTracks().forEach((track) => track.stop());
        else stream = camera;
        return camera;
      });
      const [camera, reader] = await Promise.all([opened, import("jsqr")]).catch((err: unknown) => {
        stopWith(whyNoCamera(err));
        return [null, null];
      });
      if (over || !camera || !reader) return;
      // As when a call comes in, or the permission is taken back.
      for (const track of camera.getTracks()) {
        track.addEventListener("ended", () => stopWith("join.cameraStopped"));
      }
      screen.srcObject = camera;
      try {
        await screen.play();
      } catch {
        return stopWith("join.cameraFailed");
      }
      if (over) return;
      setIsOn(true);

      const canvas = document.createElement("canvas");
      const picture = canvas.getContext("2d", { willReadFrequently: true });
      if (!picture) return stopWith("join.cameraFailed");
      const look = () => {
        if (over) return;
        const began = performance.now();
        const text = readCode(screen, canvas, picture, reader.default);
        if (text) {
          turnOff();
          return onText(text);
        }
        const took = performance.now() - began;
        next = window.setTimeout(look, Math.max(PAUSE_MS, took * PAUSE_PER_LOOK));
      };
      look();
    };

    const onHidden = () => {
      if (document.visibilityState === "hidden") stopWith("join.cameraStopped");
    };
    const onLeave = () => stopWith(null);
    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("pagehide", onLeave);
    void scan();
    return () => {
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("pagehide", onLeave);
      turnOff();
    };
  }, [onText, onStop]);

  return (
    <div className="flex flex-col items-start gap-3">
      <Text role="status" className="text-sm">
        {t("en", isOn ? "join.scanning" : "join.cameraStarting")}
      </Text>
      {/* Safari on an iPhone needs all three, or shows nothing, or opens its own player. */}
      <video
        ref={video}
        playsInline
        muted
        autoPlay
        aria-label={t("en", "join.picture")}
        className="aspect-square w-full max-w-sm rounded-md bg-zinc-900 object-cover"
      />
      <button type="button" data-focus onClick={() => onStop(null)} className={SECOND_BUTTON}>
        {t("en", "join.closeCamera")}
      </button>
    </div>
  );
}

function openCamera(): Promise<MediaStream> {
  // Missing on a page without https, and inside some other apps.
  const devices = navigator.mediaDevices as MediaDevices | undefined;
  if (!devices?.getUserMedia) return Promise.reject(new Error("no camera here"));
  return devices.getUserMedia({
    audio: false,
    // The one on the back, if there is one.
    video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } },
  });
}

function whyNoCamera(err: unknown): CopyKey {
  const name = err instanceof DOMException ? err.name : "";
  if (name === "NotAllowedError") return "join.cameraRefused";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "join.noCamera";
  return "join.cameraFailed";
}

function readCode(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  picture: CanvasRenderingContext2D,
  read: typeof Reader,
): string | null {
  const { videoWidth, videoHeight } = video;
  if (!videoWidth || !videoHeight) return null;
  const scale = Math.min(1, LONGEST_SIDE / Math.max(videoWidth, videoHeight));
  const [width, height] = [Math.round(videoWidth * scale), Math.round(videoHeight * scale)];
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  picture.drawImage(video, 0, 0, width, height);
  const { data } = picture.getImageData(0, 0, width, height);
  // Our codes are always black on white.
  return read(data, width, height, { inversionAttempts: "dontInvert" })?.data || null;
}
