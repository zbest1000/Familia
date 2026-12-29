// The icons are from Lucide (ISC license): see apps/web/src/lib/lucide-license.txt. They are the
// ones of the website, so that people find their way on both.

import { ink, kind as kindColor } from "@familia/tokens";
import { StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import type { RecordKind } from "@familia/domain";

/** The lines of each icon, on a square of 24. */
export const ICONS = {
  home: "M4 11l8-7 8 7v9h-5v-6H9v6H4z",
  records: "M6 3h9l3 3v15H6zM9 10h6M9 14h6M9 18h3",
  add: "M12 5v14M5 12h14",
  family:
    "M9 11a3 3 0 100-6 3 3 0 000 6zM3 20v-2a4 4 0 014-4h4a4 4 0 014 4v2M16 5a3 3 0 010 6M18 14a4 4 0 013 4v2",
  me: "M12 11a4 4 0 100-8 4 4 0 000 8zM5 21v-2a5 5 0 015-5h4a5 5 0 015 5v2",
  goOn: "M9 6l6 6-6 6",
  /** Leads out of the app. */
  website: "M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6",
} as const;

export function Icon({ lines, color = ink[900] }: { lines: string; color?: string }) {
  return (
    <Svg
      width={24}
      height={24}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      // The words beside it say the same.
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Path d={lines} />
    </Svg>
  );
}

export type Kind =
  | RecordKind
  | "measurements"
  | "checkIns"
  | "documents"
  | "careTeam"
  | "insurance";

const PLAIN = { soft: ink[100], deep: ink[900] };

const LOOKS: Record<Kind, { soft: string; deep: string; icon: string }> = {
  conditions: {
    ...kindColor.conditions,
    icon: "M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5M3.22 13H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27",
  },
  medications: {
    ...kindColor.medications,
    icon: "M10.5 20.5l10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7M8.5 8.5l7 7",
  },
  allergies: {
    ...kindColor.allergies,
    icon: "M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0M12 16.5A4.5 4.5 0 1 1 7.5 12 4.5 4.5 0 1 1 12 7.5a4.5 4.5 0 1 1 4.5 4.5 4.5 4.5 0 1 1-4.5 4.5",
  },
  vaccines: {
    ...kindColor.vaccines,
    icon: "M18 2l4 4M17 7l3-3M19 9 8.7 19.3c-1 1-2.5 1-3.4 0l-.6-.6c-1-1-1-2.5 0-3.4L15 5M9 11l4 4M5 19l-3 3M14 4l6 6",
  },
  visits: {
    ...kindColor.visits,
    icon: "M11 2v2M5 2v2M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1M8 15a6 6 0 0 0 12 0v-3M18 10a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
  },
  results: {
    ...kindColor.results,
    icon: "M14.5 2v17.5c0 1.4-1.1 2.5-2.5 2.5s-2.5-1.1-2.5-2.5V2M8.5 2h7M14.5 16h-5",
  },
  documents: {
    ...kindColor.documents,
    icon: "M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2zM14 2v5a1 1 0 0 0 1 1h5M10 9H8M16 13H8M16 17H8",
  },
  measurements: { ...PLAIN, icon: "M3 3v16a2 2 0 0 0 2 2h16M7 15l4-4 3 3 6-7" },
  checkIns: {
    ...PLAIN,
    icon: "M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01",
  },
  careTeam: {
    ...PLAIN,
    icon: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M5 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75",
  },
  insurance: {
    ...PLAIN,
    icon: "M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2M16 10h2M16 14h2M6.17 15a3 3 0 0 1 5.66 0M7 11a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
  },
};

/** The icon of a kind of record, on its color. Never alone: its name is always there too. */
export function KindIcon({ kind }: { kind: Kind }) {
  // eslint-disable-next-line security/detect-object-injection -- one of our own names
  const { soft, deep, icon } = LOOKS[kind];
  return (
    <View style={[styles.box, { backgroundColor: soft }]}>
      <Icon lines={icon} color={deep} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
});
