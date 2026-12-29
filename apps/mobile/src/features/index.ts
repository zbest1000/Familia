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
    opens: { route, params },
  };
}

/** The rows of a place, in groups: those of the website in its order, then any others. */
export function entriesOf(place: Place, from: Feature[] = features): Entry[][] {
  const here = from.filter((feature) => isIn(feature, place));
  // eslint-disable-next-line security/detect-object-injection -- one of four names
  const areas = AREAS[place];
  const known = new Set(areas.flat().map(({ key }) => key));
  const others = here
    .filter(({ key }) => !known.has(key))
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((feature) => entryOf(feature));
  return [
    ...areas.map((group) =>
      group.map((area): Entry => {
        const feature = here.find(({ key }) => key === area.key);
        if (feature) return entryOf(feature, area);
        const { page, ...rest } = area;
        return { ...rest, opens: { page } };
      }),
    ),
    others,
  ].filter((group) => group.length > 0);
}

/** One of them, for a way to it from another screen. */
export function entryAt(place: Place, key: string): Entry {
  const found = entriesOf(place)
    .flat()
    .find((entry) => entry.key === key);
  if (!found) throw new Error(`there is no "${key}" in ${place}`);
  return found;
}
