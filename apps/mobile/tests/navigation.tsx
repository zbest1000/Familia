// React Navigation without a phone: one stack and one row of tabs that really go from screen to
// screen. Screens that are under another one are kept, as on a phone, inside a "ScreenView" that says so.

import {
  Children,
  createContext,
  isValidElement,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from "react";
import { BackHandler } from "react-native";

type Heard = "focus" | "blur";
type Go = (name: string, params?: object, options?: { pop?: boolean }) => void;
type Navigation = {
  navigate: Go;
  /** One more screen, also if one of that name is in front. Only a stack has it. */
  push: Go;
  goBack: () => void;
  isFocused: () => boolean;
  addListener: (event: Heard, fn: () => void) => () => void;
  setOptions: (some: Options) => void;
  dispatch: (action: { type: string }) => void;
  /** What stops the page from going away: see `usePreventRemove`. */
  stops?: Stops | undefined;
};
type Stops = (event: { data: { action: { type: string } } }) => void;
type Options = { title?: string; headerTitle?: string; headerShown?: boolean };
type Layout = (around: { children: ReactNode }) => ReactNode;
type ScreenElement = {
  name: string;
  component: ComponentType<object>;
  initialParams?: object;
  options?: Options;
  layout?: Layout;
};
type Route = { key: number; name: string; params: object; isTab?: boolean };

/** What a navigator is given, as far as this one knows it. */
type Given = {
  children: ReactNode;
  screenOptions?: Options;
  screenLayout?: Layout;
};

/** For a screen that a test shows alone. A test can watch `alone.navigate`. */
export const alone: Navigation = {
  navigate: () => {},
  push: () => {},
  goBack: () => {},
  isFocused: () => true,
  addListener: () => () => {},
  setOptions: () => {},
  dispatch: () => alone.goBack(),
};

/** The arrow in the header, or the swipe of an iPhone. */
export function arrow(navigation = alone): void {
  const action = { type: "POP" };
  if (navigation.stops) navigation.stops({ data: { action } });
  else navigation.dispatch(action);
}

export function usePreventRemove(isStopped: boolean, stops: Stops): void {
  const navigation = useNavigation();
  useEffect(() => {
    if (!isStopped) return undefined;
    navigation.stops = stops;
    return () => {
      navigation.stops = undefined;
    };
  });
}

/**
 * What stands beside all navigators, such as the one that opens what was pressed outside the app, has
 * `alone` too. A test can turn this on: then it really moves the outer stack, as on a phone.
 */
export const outer = { moves: false };

const Here = createContext<Navigation>(alone);
const IsFocused = createContext(true);
/** `{ screen: "Records" }` for the tabs, as the stack was asked for them. */
const InnerScreen = createContext<{ screen?: string } | undefined>(undefined);

const InContainer = createContext(false);
/** A test can turn it on: then a screen that needs a container and has none fails, as on a phone. */
export const strict = { is: false };
function useContainer(): void {
  if (!useContext(InContainer) && strict.is) throw new Error("There is no NavigationContainer");
}

export const useNavigation = () => {
  useContainer();
  return useContext(Here);
};
export const useIsFocused = () => {
  useContainer();
  return useContext(IsFocused);
};
export const NavigationContainer = ({ children }: { children: ReactNode }) => (
  <InContainer value={true}>{children}</InContainer>
);
export const DefaultTheme = { dark: false, colors: {}, fonts: {} };

function screensIn(children: ReactNode): ScreenElement[] {
  return Children.toArray(children)
    .filter((child): child is ReactElement<ScreenElement> => isValidElement(child))
    .map((child) => child.props);
}

function OneScreen({
  screen,
  route,
  isTop,
  go,
  push = go,
  back,
  given = {},
}: {
  screen: ScreenElement;
  route: Route;
  isTop: boolean;
  go: Go;
  push?: Go;
  back: () => void;
  given?: Partial<Given>;
}) {
  const focused = useContext(IsFocused) && isTop;
  const isFocused = useRef(focused);
  isFocused.current = focused;
  const listeners = useRef<{ event: Heard; fn: () => void }[]>([]);
  const before = useRef(focused);
  useEffect(() => {
    if (before.current === focused) return;
    before.current = focused;
    for (const { event, fn } of [...listeners.current]) {
      if (event === (focused ? "focus" : "blur")) fn();
    }
  }, [focused]);

  const [own, setOwn] = useState<Options>({});
  const ways = useRef({ go, push, back });
  ways.current = { go, push, back };
  const navigation = useMemo<Navigation>(
    () => ({
      navigate: (...to) => ways.current.go(...to),
      push: (...to) => ways.current.push(...to),
      goBack: () => ways.current.back(),
      dispatch: () => ways.current.back(),
      isFocused: () => isFocused.current,
      setOptions: (some) => setOwn((before) => ({ ...before, ...some })),
      addListener: (event, fn) => {
        const one = { event, fn };
        listeners.current.push(one);
        return () => void listeners.current.splice(listeners.current.indexOf(one), 1);
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one for the life of the screen
    [],
  );
  const Component = screen.component;
  // As getHeaderTitle: an empty `headerTitle` counts, and is no title.
  const { title, headerTitle, headerShown } = {
    ...given.screenOptions,
    ...screen.options,
    ...own,
  };
  const around = screen.layout ?? given.screenLayout ?? (({ children }) => children);
  return (
    <ScreenView isCovered={!isTop}>
      <Here value={navigation}>
        <IsFocused value={focused}>
          {headerShown === false || route.isTab ? null : (
            <HeaderBar title={headerTitle ?? title ?? screen.name} />
          )}
          <InnerScreen value={route.params}>
            {around({ children: <Component {...{ route, navigation }} /> })}
          </InnerScreen>
        </IsFocused>
      </Here>
    </ScreenView>
  );
}

const HeaderBar = "HeaderBar" as unknown as ComponentType<{ title: string }>;
const ScreenView = "ScreenView" as unknown as ComponentType<{
  isCovered: boolean;
  children: ReactNode;
}>;

let keys = 0;

function useScreens(children: ReactNode) {
  const screens = screensIn(children);
  const names = screens.map(({ name }) => name);
  if (new Set(names).size < names.length) throw new Error(`two screens have one name: ${names}`);
  const parent = useNavigation();
  const find = (name: string) => screens.find((screen) => screen.name === name);
  const routeTo = (screen: ScreenElement, params?: object): Route => ({
    key: ++keys,
    name: screen.name,
    params: { ...screen.initialParams, ...params },
  });
  return { screens, parent, find, routeTo };
}

export const createNativeStackNavigator = () => ({
  Screen: (_: ScreenElement) => null,
  Navigator: function Stack(given: Given) {
    const { children } = given;
    const { screens, parent, find, routeTo } = useScreens(children);
    const [routes, setRoutes] = useState<Route[]>(() => [routeTo(screens[0] as ScreenElement)]);
    const now = useRef(routes);
    now.current = routes;
    const back = () => setRoutes((all) => (all.length > 1 ? all.slice(0, -1) : all));
    useEffect(() => {
      const button = BackHandler.addEventListener("hardwareBackPress", () => {
        if (now.current.length < 2) return false;
        back();
        return true;
      });
      return () => button.remove();
    }, []);
    // As StackRouter 7 does: one more, unless it is the current one, or `pop` goes back to it.
    const go: Go = (name, params, options) => {
      const screen = find(name);
      if (!screen) return parent.navigate(name, params, options);
      setRoutes((all) => {
        const next = routeTo(screen, params);
        const isTop = all.at(-1)?.name === name;
        const at = isTop || options?.pop ? all.map((one) => one.name).lastIndexOf(name) : -1;
        if (at < 0) return [...all, next];
        return [...all.slice(0, at), { ...next, key: (all[at] as Route).key }];
      });
    };
    const goNow = useRef(go);
    goNow.current = go;
    useEffect(() => {
      if (!outer.moves || parent !== alone) return undefined;
      const before = alone.navigate;
      alone.navigate = (...to) => goNow.current(...to);
      return () => void (alone.navigate = before);
    }, [parent]);
    const push: Go = (name, params) => {
      const screen = find(name);
      if (!screen) return parent.push(name, params);
      setRoutes((all) => [...all, routeTo(screen, params)]);
    };
    return routes.map((route, at) => (
      <OneScreen
        key={route.key}
        screen={find(route.name) as ScreenElement}
        route={route}
        isTop={at === routes.length - 1}
        {...{ go, push, back, given }}
      />
    ));
  },
});

export const createBottomTabNavigator = () => ({
  Screen: (_: ScreenElement) => null,
  Navigator: function Tabs(given: Given & { tabBar: (bar: object) => ReactNode }) {
    const { children, tabBar } = given;
    const { screens, parent, find, routeTo } = useScreens(children);
    const outer = useContext(InnerScreen);
    const [name, setName] = useState((screens[0] as ScreenElement).name);
    const visited = useRef(new Map<string, Route>());
    const now = useRef(name);
    now.current = name;
    useEffect(() => {
      const button = BackHandler.addEventListener("hardwareBackPress", () => {
        const first = (screens[0] as ScreenElement).name;
        if (!parent.isFocused() || now.current === first) return false;
        setName(first);
        return true;
      });
      return () => button.remove();
      // eslint-disable-next-line react-hooks/exhaustive-deps -- the first tab never changes
    }, []);
    useEffect(() => {
      if (outer?.screen) setName(outer.screen);
    }, [outer]);
    const current = find(name) ? name : (screens[0] as ScreenElement).name;
    if (!visited.current.has(current)) {
      visited.current.set(current, {
        ...routeTo(find(current) as ScreenElement),
        isTab: true,
      });
    }
    const go: Go = (to, ...rest) => (find(to) ? setName(to) : parent.navigate(to, ...rest));
    return (
      <>
        {[...visited.current.values()].map((route) => {
          const screen = find(route.name);
          return screen ? (
            <OneScreen
              key={route.key}
              screen={screen}
              route={route}
              isTop={route.name === current}
              {...{ go, push: parent.push, back: parent.goBack, given }}
            />
          ) : null;
        })}
        {tabBar({
          state: {
            index: screens.findIndex((screen) => screen.name === current),
            routes: screens.map((screen) => ({ key: screen.name, name: screen.name })),
          },
          descriptors: Object.fromEntries(
            screens.map(({ name: key, options }) => [key, { options }]),
          ),
          navigation: { emit: () => ({ defaultPrevented: false }), navigate: setName },
        })}
      </>
    );
  },
});
