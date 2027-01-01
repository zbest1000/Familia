/** As in a build without any native code of our own: see `tests/glance-module.ts` for one with it. */
export const requireOptionalNativeModule = <T>(_name: string): T | null => null;
