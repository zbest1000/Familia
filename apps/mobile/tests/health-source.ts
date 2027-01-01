// A health app without a phone. `phone` says what is on it and what the person answers.
// Use it so: vi.mock("../src/lib/native-health", () => import("./health-source"));

import { vi } from "vitest";

import type { HealthSource, HealthType, NewNumbers } from "../src/lib/health-source";

const NOTHING: NewNumbers = { days: [], measurements: [] };

const atStart = () => ({
  state: "ready" as Awaited<ReturnType<HealthSource["find"]>>,
  allowed: [] as HealthType[],
  /** What the person says if the phone asks. */
  saysYes: true,
  has: {} as Partial<Record<HealthType, NewNumbers>>,
});
export const phone = atStart();

export const nativeHealth = {
  app: "google_health_connect" as HealthSource["app"],
  tellsRefusal: true,
  find: vi.fn(async () => phone.state),
  allowed: vi.fn(async () => [...phone.allowed]),
  ask: vi.fn(async (type: HealthType) => {
    if (phone.saysYes) phone.allowed.push(type);
    return phone.saysYes;
  }),
  read: vi.fn<HealthSource["read"]>(async (type) => phone.has[type] ?? NOTHING),
  open: vi.fn(async () => {}),
} satisfies HealthSource;

/** Before each test: nothing is allowed, and there is nothing to read. */
export function emptyPhone() {
  Object.assign(phone, atStart());
  Object.assign(nativeHealth, { app: "google_health_connect", tellsRefusal: true });
  const { find, allowed, ask, read, open } = nativeHealth;
  for (const call of [find, allowed, ask, read, open]) call.mockClear();
}
