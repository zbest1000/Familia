import { useEffect, useRef } from "react";

/** Whether the screen that began something is still there when the answer comes. */
export function useHere(): () => boolean {
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  return () => here.current;
}
