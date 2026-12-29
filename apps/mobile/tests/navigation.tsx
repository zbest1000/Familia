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
  goBack: () => void;
  isFocused: () => boolean;
  addListener: (event: Heard, fn: () => void) => () => void;
};
type ScreenElement = {
  name: string;
  component: ComponentType<object>;
  initialParams?: object;
  options?: { title?: string; headerShown?: boolean };
};
type Route = { key: number; name: string; params: object; isTab?: boolean };

/** For a screen that a test shows alone. A test can watch `alone.navigate`. */
export const alone: Navigation = {
  navigate: () => {},
  goBack: () => {},
  isFocused: () => true,
  addListener: () => () => {},
};

const Here = createContext<Navigation>(alone);
const IsFocused = createContext(true);
/** `{ screen: "Records" }` for the tabs, as the stack was asked for them. */
const InnerScreen = createContext<{ screen?: string } | undefined>(undefined);

export const useNavigation = () => useContext(Here);
export const useIsFocused = () => useContext(IsFocused);
export const NavigationContainer = ({ children }: { children: ReactNode }) => children;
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
  back,
}: {
  screen: ScreenElement;
  route: Route;
  isTop: boolean;
  go: Go;
  back: () => void;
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

  const ways = useRef({ go, back });
  ways.current = { go, back };
  const navigation = useMemo<Navigation>(
    () => ({
      navigate: (...to) => ways.current.go(...to),
      goBack: () => ways.current.back(),
      isFocused: () => isFocused.current,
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
  const { title, headerShown } = screen.options ?? {};
  return (
    <ScreenView isCovered={!isTop}>
      <Here value={navigation}>
        <IsFocused value={focused}>
          {headerShown === false || route.isTab ? null : <HeaderBar title={title ?? screen.name} />}
          <InnerScreen value={route.params}>
            <Component {...{ route, navigation }} />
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
const TabBar = "TabBar" as unknown as ComponentType<{ children: ReactNode }>;
const TabButton = "Pressable" as unknown as ComponentType<{
  accessibilityRole: string;
  accessibilityState: object;
  onPress: () => void;
  children: string;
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
  Navigator: function Stack({ children }: { children: ReactNode }) {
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
    return routes.map((route, at) => (
      <OneScreen
        key={route.key}
        screen={find(route.name) as ScreenElement}
        route={route}
        isTop={at === routes.length - 1}
        {...{ go, back }}
      />
    ));
  },
});

export const createBottomTabNavigator = () => ({
  Screen: (_: ScreenElement) => null,
  Navigator: function Tabs({ children }: { children: ReactNode }) {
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
              {...{ go, back: parent.goBack }}
            />
          ) : null;
        })}
        <TabBar>
          {screens.map((screen) => (
            <TabButton
              key={screen.name}
              accessibilityRole="tab"
              accessibilityState={{ selected: screen.name === current }}
              onPress={() => setName(screen.name)}
            >
              {screen.options?.title ?? screen.name}
            </TabButton>
          ))}
        </TabBar>
      </>
    );
  },
});
