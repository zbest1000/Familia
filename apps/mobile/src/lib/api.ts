// The API client of the phone app, and the session that it uses. The session is kept with
// expo-secure-store (hardware-backed where available). On an iPhone that can be read and written
// only while the phone is unlocked. The app can run while it is locked, so each use can fail.

import { isAboutFamilies, shownNamesIn } from "@familia/records";
import { FamiliaClient, isUnauthorized, type Me } from "@familia/sdk";
import Constants from "expo-constants";
import { randomUUID } from "expo-crypto";
import * as SecureStore from "expo-secure-store";

import { reachable } from "./address";
import { forgetAll, type WhyOver } from "./at-sign-out";
import { noteNotRenewed } from "./not-renewed";

const baseUrl = reachable(
  (Constants.expoConfig?.extra as { apiBaseUrl?: string } | undefined)?.apiBaseUrl ??
    "http://localhost:3000",
);

const ACCESS_KEY = "familia.accessToken";
const REFRESH_KEY = "familia.refreshToken";
const USER_KEY = "familia.userId";
const DEVICE_KEY = "familia.deviceId";
/** There while the tokens of a session that is over may still be kept. It says why it is over. */
const OVER_KEY = "familia.sessionOver";
/** There only for a moment, to see whether anything can be kept now. */
const TEST_KEY = "familia.canKeep";

/** One sign-in. Renewing changes its tokens, and signing in again makes another one. */
type Session = {
  userId: string | null;
  access: string;
  refresh: string | null;
  /** The access token that the phone keeps, with all that belongs to it. Null if it keeps none. */
  stored: string | null;
  /** A refresh token works once, so everyone who needs a renewal waits for the same one. */
  renewing: Promise<Renewal> | null;
  /** The answer to a renewal was lost, so the API may have a session that we can't end. */
  renewalLost: boolean;
  /** Set once signing out has begun. Then only signing out renews, and nothing is stored. */
  signingOut: Promise<boolean> | null;
};
type Renewal = "renewed" | "refused";

let current: Session | null = null;
let cachedDeviceId: string | null = null;

function startSession(userId: string | null, access: string, refresh: string | null): Session {
  current = {
    userId,
    access,
    refresh,
    stored: null,
    renewing: null,
    renewalLost: false,
    signingOut: null,
  };
  return current;
}

let listeners: Array<(token: string | null) => void> = [];

export function onAuthChange(fn: (token: string | null) => void): () => void {
  listeners.push(fn);
  return () => {
    listeners = listeners.filter((l) => l !== fn);
  };
}

let notReadyListeners: Array<() => void> = [];

/** When the API refused a request because the account is not ready, or not any more. */
export function onNotReady(fn: () => void): () => void {
  notReadyListeners.push(fn);
  return () => {
    notReadyListeners = notReadyListeners.filter((l) => l !== fn);
  };
}

let savedListeners: Array<() => void> = [];

/** After each request that may have changed something of theirs, whichever screen sent it. */
export function onSaved(fn: () => void): () => void {
  savedListeners.push(fn);
  return () => {
    savedListeners = savedListeners.filter((l) => l !== fn);
  };
}

function notify(token: string | null): void {
  for (const l of listeners) l(token);
}

// ---- What the phone keeps ----

let lastWrite: Promise<void> = Promise.resolve();

/** One after the other, so that a slow write never lands after a newer one. */
function inTurn(write: () => Promise<void>): Promise<void> {
  const done = lastWrite.then(write);
  lastWrite = done.catch(() => undefined);
  return done;
}

function store(session: Session): Promise<void> {
  return inTurn(async () => {
    if (session !== current || session.signingOut) return;
    const { access, refresh, userId } = session;
    if (session.stored === access) return;
    // First: if it ends after this one, the next start can still renew the session.
    if (refresh) await SecureStore.setItemAsync(REFRESH_KEY, refresh);
    await SecureStore.setItemAsync(ACCESS_KEY, access);
    if (userId) await SecureStore.setItemAsync(USER_KEY, userId);
    // Last: until then, the tokens of the session before could still be there.
    await SecureStore.deleteItemAsync(OVER_KEY);
    session.stored = access;
  });
}

/**
 * Tries again to keep what could not be kept or read, if there is anything. Call it when the phone
 * is surely unlocked, such as when the app comes to the front. It never fails.
 */
export async function storeAgain(): Promise<void> {
  cachedDeviceId ??= await deviceId();
  if (current) await store(current).catch(() => undefined);
}

/**
 * Removes each of them, also if another one can't be removed. The next start then tries
 * again. It knows from `OVER_KEY`, which goes only when nothing is left. What the features keep
 * of the person goes with the session, and whose it is stays known until that is done.
 */
function removeStored(userId: string | null, why: WhyOver): Promise<void> {
  return inTurn(async () => {
    await SecureStore.setItemAsync(OVER_KEY, why).catch(() => undefined);
    const removed = await Promise.allSettled([
      SecureStore.deleteItemAsync(ACCESS_KEY),
      SecureStore.deleteItemAsync(REFRESH_KEY),
      forgetAll(userId, why).then(() => SecureStore.deleteItemAsync(USER_KEY)),
    ]);
    if (removed.some(({ status }) => status === "rejected")) {
      throw new Error("could not remove all of the session");
    }
    await SecureStore.deleteItemAsync(OVER_KEY);
  });
}

/** All that the phone keeps of a session. It fails if any of it can't be read. */
async function readStored() {
  return {
    access: await SecureStore.getItemAsync(ACCESS_KEY),
    refresh: await SecureStore.getItemAsync(REFRESH_KEY),
    userId: await SecureStore.getItemAsync(USER_KEY),
    over: await SecureStore.getItemAsync(OVER_KEY),
  };
}

/**
 * Who is signed in at a start, with null for nobody. "cantRead" is neither: the phone is locked,
 * or what it keeps is broken, for example after it was restored from a backup. Then nothing of
 * theirs may be removed. It can be called again, and signing in replaces what is broken.
 */
export async function bootstrapSession(): Promise<
  { accessToken: string | null; userId: string | null } | "cantRead"
> {
  current = null;
  const kept = await readStored().catch(() => null);
  if (!kept) return "cantRead";
  const { access, refresh, userId, over } = kept;
  if (access && over === null) startSession(userId, access, refresh).stored = access;
  // They signed out, and something could not be removed then. Nothing is shown before this. If it
  // still can't be, the next start tries again.
  else if (access || refresh || userId || over !== null) {
    // If nobody knows why, as if they had signed out: then the most goes.
    const why = over === "ended" ? "ended" : "signedOut";
    await removeStored(userId, why).catch(() => undefined);
  }
  cachedDeviceId = await deviceId();
  return { accessToken: getAccessToken(), userId: getUserId() };
}

/**
 * A random ID that this phone keeps, also after signing out, so that signing in
 * again is not reported as a new device. Best effort: without one it is.
 */
async function deviceId(): Promise<string | null> {
  try {
    const kept = await SecureStore.getItemAsync(DEVICE_KEY);
    if (kept) return kept;
    const id = randomUUID();
    await SecureStore.setItemAsync(DEVICE_KEY, id);
    return id;
  } catch {
    return null;
  }
}

export async function setSession(args: {
  userId: string;
  accessToken: string;
  refreshToken: string;
}): Promise<void> {
  const session = startSession(args.userId, args.accessToken, args.refreshToken);
  // If it can't be stored now, `storeAgain` tries it again. Until then it can't be renewed, and
  // they are signed in until the app is closed.
  await store(session).catch(() => undefined);
  notify(args.accessToken);
}

/** Only if it is still the one that is used here. Someone else may have signed in. */
async function endHere(session: Session, why: WhyOver): Promise<void> {
  if (session !== current) return;
  current = null;
  const removed = removeStored(session.userId, why);
  notify(null);
  // What can't be removed now is not used at the next start, which removes it. Only if the
  // phone can't note that either is it used again, unless the API ended the session.
  await removed.catch(() => undefined);
}

// ---- Renewing ----

/** For requests about a session itself. They are never renewed or sent again. */
const clientFor = (session: Session | null) =>
  new FamiliaClient({
    baseUrl,
    getAuthToken: () => session?.access ?? null,
    getDeviceId: () => cachedDeviceId,
  });

/** The only way to renew. It fails if the API could not be asked. */
function renew(session: Session): Promise<Renewal> {
  session.renewing ??= askToRenew(session).finally(() => {
    session.renewing = null;
  });
  return session.renewing;
}

/** Fails if nothing can be kept now. Reading would not tell: what isn't there is no error. */
async function checkCanKeep(): Promise<void> {
  await SecureStore.setItemAsync(TEST_KEY, "1");
  await SecureStore.deleteItemAsync(TEST_KEY);
}

async function askToRenew(session: Session): Promise<Renewal> {
  if (!session.refresh) return "refused";
  // A refresh token works once. If the next one can't be kept, they would be signed out at the
  // next start. So the request fails here, as it does without a connection.
  await checkCanKeep();
  try {
    const tokens = await clientFor(null).refresh(session.refresh);
    session.access = tokens.accessToken;
    session.refresh = tokens.refreshToken;
    session.renewalLost = false;
  } catch (err) {
    if (isUnauthorized(err)) return "refused";
    // Unless the API said no, it may have renewed the session.
    const status = (err as { response?: { status?: number } }).response?.status ?? 0;
    if (status < 400 || status >= 500) session.renewalLost = true;
    noteNotRenewed(err);
    throw err;
  }
  // Not awaited: requests don't have to wait for it. If the phone was locked just now, it fails,
  // and `storeAgain` tries it again. Only if the app ends before that do they sign in again.
  void store(session).catch(() => undefined);
  return "renewed";
}

/**
 * Sends a request for the person who is signed in. An access token works for 15 minutes, so
 * if it is refused, the session is renewed once and the request sent again. If the API
 * refuses to renew it, the session has ended, and ends here too.
 */
async function fetchSignedIn(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const response = await sendSignedIn(input, init);
  const method = init?.method ?? (input instanceof Request ? input.method : "GET");
  if (response.ok && method.toUpperCase() !== "GET") for (const l of savedListeners) l();
  return withShownNames(input instanceof Request ? input.url : String(input), response);
}

/** Names of other people and of families arrive ready to be shown, so that no page can forget it. */
async function withShownNames(url: string, response: Response): Promise<Response> {
  const { status, ok } = response;
  if (!ok || status === 204 || !isAboutFamilies(url)) return response;
  return new Response(shownNamesIn(url, await response.text()), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function sendSignedIn(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const request = new Request(input instanceof URL ? input.href : input, init);
  const session = current;
  if (!session) return fetch(request);

  const isOver = () => session !== current || session.signingOut !== null;
  const used = session.access;
  request.headers.set("Authorization", `Bearer ${used}`);
  // A copy, because a body can be sent only once.
  const response = await fetch(request.clone());
  if (response.status !== 401 || isOver()) return response;

  if (session.access === used && (await renew(session)) === "refused") {
    void endHere(session, "ended");
    return response;
  }
  if (isOver()) return response;
  request.headers.set("Authorization", `Bearer ${session.access}`);
  return fetch(request);
}

/** The person who is signed in, or null if nobody is any more. */
export async function whoIsSignedIn(): Promise<Me | null> {
  try {
    return await api.me();
  } catch (err) {
    if (isUnauthorized(err) && (!current || current.signingOut)) return null;
    throw err;
  }
}

// ---- Signing out ----

/**
 * Ends the session at the API too, so that the list of signed-in devices no longer has
 * this phone. Signs out here in any case. False if we don't know that the API ended it, so
 * that the list may still have this phone.
 */
export function signOut(): Promise<boolean> {
  const session = current;
  if (!session) return Promise.resolve(true);
  session.signingOut ??= endEverywhere(session);
  return session.signingOut;
}

async function endEverywhere(session: Session): Promise<boolean> {
  const told = await endAtApi(session).catch(() => false);
  await endHere(session, "signedOut");
  return told;
}

async function endAtApi(session: Session): Promise<boolean> {
  const client = clientFor(session);
  const end = async (): Promise<"ended" | "refused"> => {
    try {
      await client.signout();
      return "ended";
    } catch (err) {
      if (isUnauthorized(err)) return "refused";
      throw err;
    }
  };
  if ((await end()) === "ended") return true;
  // Too old, or renewed meanwhile. If it can't be renewed either, it had ended already.
  if ((await renew(session)) === "refused") return session.refresh !== null && !session.renewalLost;
  await end();
  return true;
}

export function getAccessToken(): string | null {
  return current?.access ?? null;
}

export function getUserId(): string | null {
  return current?.userId ?? null;
}

export const api = new FamiliaClient({
  baseUrl,
  getDeviceId: () => cachedDeviceId,
  fetch: fetchSignedIn,
  onNotReady: () => {
    for (const l of notReadyListeners) l();
  },
});
