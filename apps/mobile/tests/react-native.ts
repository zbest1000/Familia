// The parts of React Native that the tested screens use, without a phone.

export const ActivityIndicator = "ActivityIndicator";
export const KeyboardAvoidingView = "KeyboardAvoidingView";
export const Pressable = "Pressable";
export const ScrollView = "ScrollView";
export const Text = "Text";
export const TextInput = "TextInput";
export const View = "View";
export const Alert = { alert: () => {} };
export const Platform = { OS: "ios" };
export const StyleSheet = { create: <T>(styles: T) => styles };
