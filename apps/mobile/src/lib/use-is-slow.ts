import { useEffect, useState } from "react";

import { SOON } from "../ui/states";

/**
 * Whether the page has been there as long as `Loading` waits before it shows its gray shapes. For
 * what comes together with them, such as the filters of a list, so that nothing moves down later.
 */
export function useIsSlow(): boolean {
  const [isSlow, setSlow] = useState(false);
  useEffect(() => {
    const wait = setTimeout(() => setSlow(true), SOON);
    return () => clearTimeout(wait);
  }, []);
  return isSlow;
}
