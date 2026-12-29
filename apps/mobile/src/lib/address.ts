import { Platform } from "react-native";

/** What an Android emulator calls the computer that it runs on. */
const EMULATOR_HOST = "10.0.2.2";

/**
 * An address as this device can reach it. "localhost" is the computer for an iPhone simulator,
 * but an Android emulator means itself by it. Only development has such addresses: every other
 * one stays as it is.
 */
export function reachable(address: string): string {
  if (Platform.OS !== "android") return address;
  const local = ["http://localhost", "http://127.0.0.1"].find(
    (start) => address === start || address.startsWith(`${start}:`),
  );
  return local ? `http://${EMULATOR_HOST}${address.slice(local.length)}` : address;
}
