import type { HealthSource } from "./health-source";

// For anything that is no phone. Metro takes native-health.android.ts or native-health.ios.ts in
// its place, so that neither phone loads the library of the other one.
export const nativeHealth: HealthSource | null = null;
