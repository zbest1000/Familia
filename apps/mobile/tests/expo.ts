import { native } from "./lock-module";

/**
 * As in a build without the module for widgets: see `tests/glance-module.ts` for one with it. The one of
 * the lock is in every build that has a lock.
 */
export const requireOptionalNativeModule = (name: string): unknown =>
  name === "FamiliaLock" ? native : null;
