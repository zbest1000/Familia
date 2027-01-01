// react-native-android-widget on a pretend phone. The parts are made into the same tree as by the
// real library, which has no hooks either: see its src/api/build-widget-tree.ts.

import type { ReactElement, ReactNode } from "react";
import type {
  WidgetInfo,
  WidgetRepresentation,
  WidgetTaskHandler,
} from "react-native-android-widget";

type Props = Record<string, unknown> & { children?: ReactNode };
export type Tree = { type: string; props: Props; children: Tree[] };

const part = (type: string) => Object.assign((_: object) => null, { part: type });
export const FlexWidget = part("FlexWidget");
export const OverlapWidget = part("OverlapWidget");
export const SvgWidget = part("SvgWidget");
export const TextWidget = part("TextWidget");

const isElement = (one: unknown): one is ReactElement<Props> =>
  typeof one === "object" && one !== null && "type" in one;

export function treeOf(from: ReactElement): Tree {
  let one = from as ReactElement<Props>;
  while (!("part" in (one.type as object))) {
    one = (one.type as (props: Props) => ReactElement<Props>)(one.props);
  }
  const { children, ...props } = one.props;
  // The library flattens one level, and takes nothing but elements.
  const inside = [children].flat().flat(1).filter(Boolean);
  if (!inside.every(isElement)) throw new Error("only elements can be drawn");
  return {
    type: (one.type as unknown as { part: string }).part,
    props,
    children: inside.map(treeOf),
  };
}

/** On the home screen. */
export const home: WidgetInfo[] = [];
export const newHome = (...all: WidgetInfo[]): void => {
  home.splice(0, home.length, ...all);
  broken.is = false;
  drawn.clear();
  order.length = 0;
};
/** What each shows now, by its ID. */
export const drawn = new Map<number, { light: Tree; dark: Tree }>();

/** Each drawing, in the order of the phone, which makes one after the other. */
export const order: { id: number; pictures: number }[] = [];

export const widget = (some: Partial<WidgetInfo> & { fontScale?: number } = {}): WidgetInfo => {
  const { fontScale = 1, ...rest } = some;
  return {
    ...{ widgetName: "NextDose", widgetId: 1, width: 170, height: 170 },
    screenInfo: { fontScale } as WidgetInfo["screenInfo"],
    ...rest,
  };
};

/** While true, no picture can be made, for example because the phone has no memory left. */
export const broken = { is: false };

function draw(id: number, picture: WidgetRepresentation): void {
  // The real one catches it, and tells nobody.
  if (broken.is) return;
  if (!("light" in picture)) throw new Error("it needs both looks");
  const { light, dark } = picture;
  order.push({ id, pictures: dark ? 2 : 1 });
  // Without a dark one, the real one shows the light one there too.
  drawn.set(id, { light: treeOf(light), dark: treeOf(dark ?? light) });
}

export const getWidgetInfo = async (name: string): Promise<WidgetInfo[]> =>
  home.filter(({ widgetName }) => widgetName === name);

/** As the real one, it doesn't wait until each is drawn. */
export async function requestWidgetUpdate({
  widgetName,
  renderWidget,
}: {
  widgetName: string;
  renderWidget: (info: WidgetInfo) => WidgetRepresentation;
}): Promise<void> {
  for (const info of await getWidgetInfo(widgetName)) draw(info.widgetId, renderWidget(info));
}

let handler: WidgetTaskHandler | undefined;
export const registerWidgetTaskHandler = (one: WidgetTaskHandler): void => void (handler = one);

type Asked = Parameters<WidgetTaskHandler>[0]["widgetAction"];
/** Android asks for one, as it does without the app being open. */
export async function ask(widgetInfo: WidgetInfo, widgetAction: Asked = "WIDGET_UPDATE") {
  const renderWidget = (picture: WidgetRepresentation) => draw(widgetInfo.widgetId, picture);
  if (!handler) throw new Error("nobody hears it");
  await handler({ widgetInfo, widgetAction, renderWidget });
}
