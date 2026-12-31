// Only Android phones have widgets that the app draws itself: see draw.android.tsx.
// This has no JSX, but needs the same extension, or Metro takes this one on Android too.

/** After each change of what the app keeps for them. It can't tell if one was not drawn. */
export const drawWidgets = async (): Promise<void> => {};
