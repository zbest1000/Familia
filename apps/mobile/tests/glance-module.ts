// The part of the app that is written in Swift and Kotlin, on a pretend phone. A test takes it with
// `vi.mock("expo", () => import("./glance-module"))`. By name it is the same as the real one: see
// `Native` in modules/glance/index.ts.

import { native as lockNative } from "./lock-module";

import type { GlanceEvent, Kept, KeptAction, Native, Why } from "../modules/glance";

const fresh = () => ({
  files: new Map<Kept, string>(),
  /** By their ID. */
  actions: new Map<string, Omit<KeptAction, "id">>(),
  /** What each call fails with, by its name, or by its name and file: "write glance". */
  fails: new Map<string, Why>(),
  /** What each call waits for. */
  waits: new Map<string, Promise<void>>(),
  /** What was called, in order. */
  calls: [] as string[],
  isUnlocked: true,
  /** What a shortcut was told, by the ID of its action. */
  told: new Map<string, string>(),
  /** How many jobs have asked for time and have not said that they are done. */
  open: 0,
  /** What iOS says of the watch. Without its app, nothing can be sent. */
  watch: { isPaired: false, hasApp: false, id: null as string | null },
  /** What iOS calls the time zone. Null: this build can't tell. */
  zone: null as string | null,
  /** Every state and every card that was sent, in order. A null for each time that a card was stopped. */
  states: [] as string[],
  cards: [] as (string | null)[],
  /** Android only: the address in what the window was opened with, until it is taken. */
  address: null as string | null,
});
export const phone = fresh();
export const newPhone = (): void => {
  Object.assign(phone, fresh());
  Object.assign(native, whole);
};
/** As in a build from before this function was there. */
export const without = (name: "takeAddress"): void => void Reflect.deleteProperty(native, name);

const hearing = new Map<GlanceEvent, Set<(said: { json: string | null }) => void>>();
export const say = (event: GlanceEvent, json: string | null = null): void =>
  hearing.get(event)?.forEach((hear) => hear({ json }));

async function call(name: string, what = ""): Promise<void> {
  const all = `${name} ${what}`.trim();
  phone.calls.push(all);
  await phone.waits.get(name);
  const code = phone.fails.get(all) ?? phone.fails.get(name);
  if (code) throw Object.assign(new Error(code), { code });
}

const native: Native = {
  read: async (what) => (await call("read", what), phone.files.get(what) ?? null),
  write: async (what, json) => (await call("write", what), void phone.files.set(what, json)),
  remove: async (what) => (await call("remove", what), void phone.files.delete(what)),
  actions: async () => {
    await call("actions");
    return [...phone.actions].map(([id, one]) => ({ id, ...one }));
  },
  noteTry: async (id) => {
    await call("noteTry");
    const one = phone.actions.get(id);
    if (one) phone.actions.set(id, { ...one, triedAt: one.triedAt ?? new Date().toISOString() });
  },
  removeAction: async (id) => (await call("removeAction"), void phone.actions.delete(id)),
  tell: async (id, went) => (await call("tell"), void phone.told.set(id, went)),
  reloadWidgets: async () => call("reloadWidgets"),
  isUnlocked: async () => (await call("isUnlocked"), phone.isUnlocked),
  beginTime: async () => (await call("beginTime"), ++phone.open),
  endTime: async () => (await call("endTime"), void phone.open--),
  watch: async () => (await call("watch"), { ...phone.watch }),
  zone: () => phone.zone,
  sendToWatch: async (state) => {
    await call("sendToWatch");
    if (!phone.watch.hasApp) throw Object.assign(new Error("noWatch"), { code: "noWatch" });
    phone.states.push(state);
  },
  sendCard: async (card) => {
    await call("sendCard");
    if (card !== null && !phone.watch.hasApp) {
      throw Object.assign(new Error("noWatch"), { code: "noWatch" });
    }
    phone.cards.push(card);
  },
  drawAgainAt: async (when) => call("drawAgainAt", String(when)),
  takeAddress: async () => {
    await call("takeAddress");
    const { address } = phone;
    phone.address = null;
    return address;
  },
  addListener: (event, hear) => {
    const all = hearing.get(event) ?? new Set();
    hearing.set(event, all.add(hear));
    return { remove: () => void all.delete(hear) };
  },
};

const whole = { ...native };

export const requireOptionalNativeModule = (name: string): unknown =>
  name === "FamiliaGlance" ? native : name === "FamiliaLock" ? lockNative : null;
