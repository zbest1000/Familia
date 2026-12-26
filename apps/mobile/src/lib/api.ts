// Singleton FAMILIA SDK client for the mobile app, with secure session
// storage backed by expo-secure-store (hardware-backed where available).

import { FamiliaClient, isUnauthorized } from "@familia/sdk";
import Constants from "expo-constants";
import { randomUUID } from "expo-crypto";
import * as SecureStore from "expo-secure-store";

const baseUrl =
  (Constants.expoConfig?.extra as { apiBaseUrl?: string } | undefined)?.apiBaseUrl ??
  "http://localhost:3000";

const ACCESS_KEY = "familia.accessToken";
const REFRESH_KEY = "familia.refreshToken";
const USER_KEY = "familia.userId";
const DEVICE_KEY = "familia.deviceId";

let cachedAccess: string | null = null;
let cachedRefresh: string | null = null;
let cachedUserId: string | null = null;
let cachedDeviceId: string | null = null;

let listeners: Array<(token: string | null) => void> = [];

export function onAuthChange(fn: (token: string | null) => void): () => void {
  listeners.push(fn);
  return () => {
    listeners = listeners.filter((l) => l !== fn);
  };
}

function notify(token: string | null): void {
  for (const l of listeners) l(token);
}

export async function bootstrapSession(): Promise<{
  accessToken: string | null;
  userId: string | null;
}> {
  try {
    cachedAccess = await SecureStore.getItemAsync(ACCESS_KEY);
    cachedRefresh = await SecureStore.getItemAsync(REFRESH_KEY);
    cachedUserId = await SecureStore.getItemAsync(USER_KEY);
  } catch {
    // It can't be read, for example after the phone was restored from a backup. Signing
    // in again replaces it.
    cachedAccess = cachedRefresh = cachedUserId = null;
  }
  cachedDeviceId = await deviceId();
  return { accessToken: cachedAccess, userId: cachedUserId };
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
  userId?: string;
  accessToken: string;
  refreshToken: string;
}): Promise<void> {
  cachedAccess = args.accessToken;
  cachedRefresh = args.refreshToken;
  if (args.userId) cachedUserId = args.userId;
  await SecureStore.setItemAsync(ACCESS_KEY, args.accessToken);
  await SecureStore.setItemAsync(REFRESH_KEY, args.refreshToken);
  if (args.userId) await SecureStore.setItemAsync(USER_KEY, args.userId);
  notify(args.accessToken);
}

export async function clearSession(): Promise<void> {
  cachedAccess = null;
  cachedRefresh = null;
  cachedUserId = null;
  try {
    await SecureStore.deleteItemAsync(ACCESS_KEY);
    await SecureStore.deleteItemAsync(REFRESH_KEY);
    await SecureStore.deleteItemAsync(USER_KEY);
  } finally {
    notify(null);
  }
}

/**
 * Ends the session at the API too, so that the list of signed-in devices no longer has
 * this phone. An access token works for 15 minutes, so an older one is renewed first.
 * Signs out here in any case. False if the API could not be told, so that the list still
 * has this phone.
 */
export async function signOut(): Promise<boolean> {
  let told = true;
  try {
    await api.signout().catch(async (err: unknown) => {
      if (!isUnauthorized(err) || !cachedRefresh) throw err;
      cachedAccess = (await api.refresh(cachedRefresh)).accessToken;
      await api.signout();
    });
  } catch (err) {
    // Refused although it could be renewed: it had ended already.
    told = isUnauthorized(err) && cachedRefresh !== null;
  }
  await clearSession();
  return told;
}

export function getAccessToken(): string | null {
  return cachedAccess;
}

export function getRefreshToken(): string | null {
  return cachedRefresh;
}

export function getUserId(): string | null {
  return cachedUserId;
}

export const api = new FamiliaClient({
  baseUrl,
  getAuthToken: () => cachedAccess,
  getDeviceId: () => cachedDeviceId,
});
