import { useNavigation } from "@react-navigation/native";
import { useEffect, useState } from "react";

import { takeNext } from "../lib/say-next";

/** What was done on the page before, from when they come to this one until they leave it. */
export function useSaid(): string | null {
  const navigation = useNavigation();
  const [said, setSaid] = useState<string | null>(null);
  useEffect(() => {
    const heard = [
      navigation.addListener("focus", () => {
        // One of the places may be in a page that is not in front itself.
        if (navigation.isFocused()) setSaid(takeNext());
      }),
      navigation.addListener("blur", () => setSaid(null)),
    ];
    return () => heard.forEach((leave) => leave());
  }, [navigation]);
  return said;
}
