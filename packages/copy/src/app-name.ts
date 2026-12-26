/**
 * The app's name, wherever a person sees it. It is not decided yet: to change it,
 * change this line. The package names, the phone app's bundle ID, the cookie and
 * the databases are not shown to anyone, and keep their names. An authenticator
 * app keeps the name from when a person set it up.
 */
export const APP_NAME = "FAMILIA";

/** For file names, where a name's spaces and signs may not be allowed. */
export const inFileNames = (name: string) =>
  name
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean)
    .join("-");

export const APP_NAME_IN_FILES = inFileNames(APP_NAME);
