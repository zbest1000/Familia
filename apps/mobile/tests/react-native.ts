// The parts of React Native that the tested screens use, without a phone.

export const ActivityIndicator = "ActivityIndicator";
export const KeyboardAvoidingView = "KeyboardAvoidingView";
export const Pressable = "Pressable";
export const ScrollView = "ScrollView";
export const Text = "Text";
export const TextInput = "TextInput";
export const View = "View";
export const Alert = { alert: () => {} };
export const AccessibilityInfo = { announceForAccessibility: (_words: string) => {} };
export const AppState = { addEventListener: () => ({ remove: () => {} }) };
export const Linking = { openURL: async () => true, openSettings: async () => {} };
/** A test for the other one changes `OS`. */
export const Platform = { OS: "ios", Version: 26 };
export const useWindowDimensions = () => ({ width: 390, height: 844, scale: 3, fontScale: 1 });
export const StyleSheet = {
  create: <T>(styles: T): T => styles,
  flatten: (style: unknown): object =>
    Array.isArray(style)
      ? Object.assign({}, ...style.map((one) => StyleSheet.flatten(one)))
      : ((style || {}) as object),
  absoluteFill: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
};

const onBack: (() => boolean)[] = [];
export const BackHandler = {
  addEventListener: (_event: string, handler: () => boolean) => {
    onBack.push(handler);
    return { remove: () => void onBack.splice(onBack.indexOf(handler), 1) };
  },
  /** Only here: presses the Back button of an Android phone. False if that leaves the app. */
  press: () => [...onBack].reverse().some((handler) => handler()),
};

export const Image = "Image";
export const Modal = "Modal";
export const Share = { share: async (_content: { message: string }) => ({ action: "shared" }) };
