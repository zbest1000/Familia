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
export const Linking = { openURL: async (_address: string): Promise<unknown> => true };
export const AppState = {
  addEventListener: (_type: string, _heard: (state: string) => void) => ({ remove: () => {} }),
};
export const Platform = { OS: "ios" };
export const StyleSheet = { create: <T>(styles: T) => styles };
