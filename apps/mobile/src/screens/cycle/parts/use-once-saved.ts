import { useIsFocused } from "@react-navigation/native";
import { useEffect, useRef } from "react";

/**
 * Calls `then` when what was being saved is not any more, whether that worked or not, and the
 * person looks at this screen. For what they left before the answer came: the form is not there
 * to say how it ended. If they look at another screen, this one loads again on their way back.
 */
export function useOnceSaved(isSaving: boolean, then: () => void): void {
  const isHere = useIsFocused();
  const wasSaving = useRef(isSaving);
  useEffect(() => {
    const isOver = wasSaving.current && !isSaving;
    wasSaving.current = isSaving;
    if (isOver && isHere) then();
  }, [isSaving, isHere, then]);
}
