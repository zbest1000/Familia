import { space } from "@familia/tokens";
import { StyleSheet } from "react-native";

/** What the pages for doctors and about other health systems share. */
export const styles = StyleSheet.create({
  parts: { gap: space.s7 },
  part: { gap: space.s3 },
  near: { gap: space.s1 },
  /** The page waits under the question who they are, with all that was chosen in it. */
  away: { display: "none" },
});
