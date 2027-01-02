// What every stack of pages has in common: that of the app, and that of a teen who waits for a guardian.

import { useNavigation } from "@react-navigation/native";
import { useMemo, type ReactNode } from "react";
import { Platform, useWindowDimensions } from "react-native";

import { colors, HEADER } from "../ui/looks";
import { Around } from "../ui/page";

import { theme } from "./theme";
import { useSaid } from "./use-said";

import type { Kind } from "../ui/Icon";

/**
 * Gives a page its title, which it writes itself. Only once that has moved away, it is in the
 * header, in the same words. A page with a head of its own gives `Screen` the name to say there, of a
 * doctor or of a record that is not sensitive. Without one, the header says the title of the route.
 */
export function Page({
  title,
  kind,
  children,
}: {
  title: string;
  kind?: Kind;
  children: ReactNode;
}) {
  const navigation = useNavigation();
  const said = useSaid();
  const around = useMemo(
    () => ({
      title,
      kind,
      said,
      onUnderHeader: (gone: string | null) => navigation.setOptions({ headerTitle: gone ?? "" }),
    }),
    [title, kind, said, navigation],
  );
  return <Around value={around}>{children}</Around>;
}

/** How the header and the ground of every page look. */
export function usePageOptions() {
  const { fontScale } = useWindowDimensions();
  // An iPhone keeps it at one size. Android lets it grow until it doesn't fit any more.
  const grown = Platform.OS === "android" ? Math.max(1, fontScale / HEADER.largest) : 1;
  return {
    headerTitle: "",
    headerTintColor: colors.text,
    headerTitleStyle: { ...theme.fonts.medium, fontSize: HEADER.fontSize / grown },
    headerBackButtonDisplayMode: "minimal",
    // The list of pages that an iPhone shows there would have no names.
    headerBackButtonMenuEnabled: false,
    headerShadowVisible: false,
    contentStyle: { backgroundColor: colors.page },
  } as const;
}
