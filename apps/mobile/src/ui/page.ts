// How the parts of a page find each other: the navigator, `Screen`, its title, its fields and the
// button that saves them.

import { createContext, useContext, useEffect, useRef, useState, type RefObject } from "react";
import { AccessibilityInfo, type HostInstance, type View } from "react-native";

import type { Kind } from "./Icon";

/** What the navigator knows of a page. `Screen` draws the title of the route with it. */
export type PageAround = {
  /** The title of the route, which is never the name of a record. */
  title?: string | undefined;
  /** For the tile above the title. */
  kind?: Kind | undefined;
  /** What was just done, on the page before: see `sayNext`. */
  said?: string | null;
  /** How much a bar that floats over the page takes from its lower end. */
  roomBelow?: number;
  /** What the header says, once the title of the page moves under it. Null: nothing any more. */
  onUnderHeader?: (title: string | null) => void;
};

/** The navigator puts it around each screen. Without it a page has the title that it gives. */
export const Around = createContext<PageAround>({});

/** A field that the page can go to. */
export type Findable = {
  /** The question, without "(optional)". */
  label: string;
  /** All of the field, with its question. */
  box: RefObject<HostInstance | null>;
  /** What it belongs to, such as a card with a name above its fields: see `Whole`. */
  whole?: RefObject<HostInstance | null> | null;
  /** They can write many lines, so its end may be far from where they write. */
  isLong?: boolean;
  /** `focus` puts the line for typing there, and not only a screen reader. */
  isTyped?: boolean;
  /** Puts the line for typing there, or a screen reader. */
  focus: () => void;
};

/** Something on the page, once it is drawn. */
export type Part = RefObject<HostInstance | null>;

/** What a page has in sight when it opens. */
export type OpensWith = {
  first: Part;
  /** All down to this one, if there is room. */
  last: Part;
  /** Where the page may begin instead of at its top, in their order: each with all of its words. */
  starts: readonly Part[];
  /** What they must not miss. The page never moves past it, also if `first` is not in sight then. */
  notPast: Part;
};

export type PageParts = {
  addField: (name: string, field: Findable) => () => void;
  /** `open` opens it if the field with this name is in it, and says whether it is. */
  addFold: (open: (name: string) => boolean) => () => void;
  /** Goes on to a field: with the keyboard, if it has one. */
  focusField: (name: string) => void;
  /**
   * Scrolls to a field and focuses it. One that is not there yet, as in a fold that opens now, is
   * waited for. If it doesn't come, `otherwise` is read aloud.
   */
  showField: (name: string, otherwise: string) => void;
  /** They type in this field now. All of it stays in sight above the keyboard, as far as it fits. */
  typesIn: (field: Pick<Findable, "box" | "whole" | "isLong">) => void;
  labelOf: (name: string) => string | undefined;
  /**
   * Says whether the lower end of a field is in sight, where it says what is wrong with it: now, and
   * whenever the page moves. Null: nobody knows.
   */
  watchField: (name: string, heard: (isSeen: boolean | null) => void) => () => void;
  /**
   * While the page opens, and when it says what was just done: brings a part in sight that is far
   * down. Not once they have moved the page.
   */
  opensWith: (what: OpensWith) => () => void;
  setTitle: (title: RefObject<HostInstance | null>) => () => void;
  /** The title has its place, or another one. */
  onTitle: () => void;
  /** The icon that stands above the title. */
  kind?: Kind | undefined;
  /** A `Foot` is there, and keeps clear of the lower edge of the phone. */
  setFoot: (isThere: boolean) => void;
  /** An `Empty` offers what there is to do, so the head doesn't offer it a second time. */
  setOffers: (isThere: boolean) => void;
};

const nowhere: PageParts = {
  addField: () => () => {},
  addFold: () => () => {},
  focusField: () => {},
  showField: (_name, otherwise) => AccessibilityInfo.announceForAccessibility(otherwise),
  typesIn: () => {},
  labelOf: () => undefined,
  watchField: () => () => {},
  opensWith: () => () => {},
  setTitle: () => () => {},
  onTitle: () => {},
  setFoot: () => {},
  setOffers: () => {},
};

/** The page that a part is on. A part that is shown alone has one that does nothing. */
export const PageContext = createContext<PageParts>(nowhere);
export const usePage = (): PageParts => useContext(PageContext);

/** Whether there is no `Screen` around it, so that it needs margins of its own. */
export const useIsAlone = (): boolean => usePage() === nowhere;

/** Whether the lower end of a field is in sight. Null without a name, or if nobody knows. */
export function useIsFieldSeen(name: string | undefined): boolean | null {
  const { watchField } = usePage();
  const [isSeen, setSeen] = useState<boolean | null>(null);
  useEffect(() => {
    if (name === undefined) return undefined;
    const stop = watchField(name, setSeen);
    return () => {
      stop();
      setSeen(null);
    };
  }, [name, watchField]);
  return isSeen;
}

/** Moves a screen reader there. Without one, nothing happens. */
export function readFrom(ref: RefObject<HostInstance | null>): void {
  if (ref.current) AccessibilityInfo.sendAccessibilityEvent(ref.current, "focus");
}

/** Without "(optional)", for a sentence. */
export const plainLabel = (label: string): string => label.replace(/ \(.*\)$/, "");

/** The nearest `Whole` around a part. */
export const WholeContext = createContext<RefObject<HostInstance | null> | null>(null);

/** Lets the page find a field by its name. Put `box` around all of it. `isTyped`: see `Findable`. */
export function useFindable(
  name: string | undefined,
  label: string,
  focus: () => void,
  isTyped = false,
): RefObject<View | null> {
  const whole = useContext(WholeContext);
  const box = useRef<View>(null);
  const now = useRef(focus);
  now.current = focus;
  const { addField } = usePage();
  useEffect(
    () =>
      name === undefined
        ? undefined
        : addField(name, {
            ...{ label: plainLabel(label), box, whole, isTyped },
            focus: () => now.current(),
          }),
    [name, label, whole, isTyped, addField],
  );
  return box;
}
