import * as all from "./all";
import { AREAS, type Area } from "./areas";

import type { Feature, Place } from "./types";
import type { WebsitePage } from "../lib/website";
import type { Kind } from "../ui/Icon";
import type { CopyKey } from "@familia/copy";

export type { Feature, Place, ScreenProps } from "./types";

/** All that have a screen on the phone. */
export const features: Feature[] = Object.values(all);

/** One row of a list, and what it opens: a screen of the app, or a page of the website. */
export type Entry = {
  key: string;
  title: CopyKey;
  about?: CopyKey | undefined;
  kind?: Kind | undefined;
  /** `about` stands below the name, which doesn't say it all. */
  explains?: boolean | undefined;
  opens: { route: string; params?: object | undefined } | { page: WebsitePage };
};

const isIn = (feature: Feature, place: Place) => [feature.place].flat().includes(place);

function entryOf(feature: Feature, area?: Area): Entry {
  const { key, title, about, kind, route, params } = feature;
  return {
    key,
    title,
    about: about ?? area?.about,
    kind: kind ?? area?.kind,
    // One with words of its own says more than its area, such as that the PIN is there too.
    explains: about ? true : area?.explains,
    opens: { route, params },
  };
}

export type EntryGroup = { title?: CopyKey | undefined; entries: Entry[] };

/** What a place leads to, in groups: those of `AREAS` in their order, then any others. */
export function groupsOf(place: Place, from: Feature[] = features): EntryGroup[] {
  const here = from.filter((feature) => isIn(feature, place));
  // eslint-disable-next-line security/detect-object-injection -- one of four names
  const areas = AREAS[place];
  const known = new Set(areas.flatMap((group) => group.areas).map(({ key }) => key));
  const others = here
    .filter(({ key }) => !known.has(key))
    .sort((a, b) => a.key.localeCompare(b.key))
    // Nobody has decided yet whether its name says it all.
    .map((feature) => ({ ...entryOf(feature), explains: true }));
  return [
    ...areas.map((group) => ({
      title: group.title,
      entries: group.areas.flatMap((area): Entry[] => {
        const feature = here.find(({ key }) => key === area.key);
        if (feature) return [entryOf(feature, area)];
        const { page, ...rest } = area;
        return page ? [{ ...rest, opens: { page } }] : [];
      }),
    })),
    { entries: others },
  ].filter(({ entries }) => entries.length > 0);
}

/** The sign of a feature. One that only adds something has a form, which begins without one. */
export function kindOf({ key, kind, place }: Feature): Kind | undefined {
  const from = [place].flat().find((one) => one !== "add");
  if (!from) return undefined;
  // eslint-disable-next-line security/detect-object-injection -- one of four names
  const areas = AREAS[from].flatMap((group) => group.areas);
  return kind ?? areas.find((area) => area.key === key)?.kind;
}

/** The same without the titles of the groups. */
export const entriesOf = (place: Place, from: Feature[] = features): Entry[][] =>
  groupsOf(place, from).map(({ entries }) => entries);

/** One of them, for a way to it from another screen. */
export function entryAt(place: Place, key: string): Entry {
  const found = entriesOf(place)
    .flat()
    .find((entry) => entry.key === key);
  if (!found) throw new Error(`there is no "${key}" in ${place}`);
  return found;
}
