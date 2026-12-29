import { useEffect, useId, useRef, type ReactNode } from "react";
import { View } from "react-native";

import { useFindable } from "../ui";
import { usePage } from "../ui/page";

/**
 * Something that has just come, such as a question: the page goes to it, so that nobody has to
 * look for it. `onThere` can put a screen reader on it, if nothing else says that it came. What was
 * there from the start of a page is `stays`: then the page begins at its title, as always.
 */
export function IntoView({
  onThere,
  stays = false,
  children,
}: {
  onThere?: () => void;
  stays?: boolean;
  children: ReactNode;
}) {
  const name = `into-view-${useId()}`;
  const box = useFindable(name, "", () => onThere?.());
  const { showField } = usePage();
  const goes = useRef(!stays);
  useEffect(() => {
    if (goes.current) showField(name, "");
  }, [showField, name]);
  return (
    <View ref={box} collapsable={false}>
      {children}
    </View>
  );
}
