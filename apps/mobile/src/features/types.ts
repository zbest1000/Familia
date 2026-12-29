import type { Kind } from "../ui/Icon";
import type { CopyKey } from "@familia/copy";
import type { ComponentType } from "react";

/** Where the way to a feature is. */
export type Place = "home" | "records" | "add" | "me";

/** What the navigator gives to a screen. `P` is what it is opened with, such as `{ id: string }`. */
export type ScreenProps<P extends object = object> = { route: { params: P } };

type AnyScreen = ComponentType<never>;

/** One area of the app that has a screen on the phone. Its row is there by itself. */
export type Feature = {
  /**
   * The name of the area. With one of `AREAS` it takes the place of the row that opens the
   * website. With any other one it gets a new row, below them.
   */
  key: string;
  /** Several, if the same row belongs into several lists. */
  place: Place | Place[];
  /** The name on the row and above the screen. */
  title: CopyKey;
  /** The title of its page, if a row says less: "Measurement" leads to "Add a measurement". */
  pageTitle?: CopyKey;
  /** What is there, below the name. */
  about?: CopyKey;
  /** For the icon of a new row. Those of `AREAS` have theirs. */
  kind?: Kind;
  /** The name of the screen for `go.to`. No other one may have it, also not with the same `screen`. */
  route: string;
  screen: AnyScreen;
  /** What it is always opened with, if the same `screen` serves several features. */
  params?: object;
  /** Screens behind the first one, such as one record or a form. Open them with `go.to`. */
  more?: { route: string; title: CopyKey; screen: AnyScreen }[];
  /** For Home, such as how many doses are left today. It shows null if it has nothing to say. */
  HomeCard?: ComponentType;
};
