// What stays when the phone draws the app anew, as Android does for another size of text: the page that was
// open and what was typed. Nothing of it is left for whoever signs in next.

import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

import { NavigationContainer } from "@react-navigation/native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it } from "vitest";

import { draftsInMemory, forgetInMemory, pageInMemory } from "../src/lib/in-memory";
import { SignedInAs } from "../src/lib/signed-in";
import { Pages } from "../src/navigation/Pages";
import { Button, Text, TextField, useForm } from "../src/ui";

import { ADA } from "./helpers";

import type * as ReactNavigation from "@react-navigation/native";
import type { ComponentType, ReactElement, ReactNode } from "react";

let shown: ReactTestRenderer | undefined;
const mount = (what: ReactElement) => act(async () => void (shown = create(what)));
const unmount = () => act(async () => shown?.unmount());
const said = () => JSON.stringify(shown?.toJSON());

afterEach(async () => {
  await unmount();
  forgetInMemory();
});

/** The real one, without what only a phone has. */
async function realPages() {
  const from = createRequire(import.meta.url).resolve("@react-navigation/native/package.json");
  const core = createRequire(from).resolve("@react-navigation/core");
  const { BaseNavigationContainer, createNavigatorFactory, useNavigationBuilder, ...real } =
    (await import(/* @vite-ignore */ pathToFileURL(core).href)) as typeof ReactNavigation;
  const ref = real.createNavigationContainerRef<Record<string, object | undefined>>();
  function InFront(given: { children: ReactNode }) {
    const { state, descriptors, NavigationContent } = useNavigationBuilder(
      real.StackRouter,
      given as never,
    );
    const { key = "" } = state.routes[state.index] ?? {};
    return <NavigationContent>{Reflect.get(descriptors, key)?.render()}</NavigationContent>;
  }
  const Stack = createNavigatorFactory(InFront)() as unknown as {
    Navigator: ComponentType<{ children: ReactNode }>;
    Screen: ComponentType<{ name: string; component: ComponentType<never> }>;
  };
  const One = ({ route }: { route: { params: { id: string } } }) => (
    <Text>{`One: ${route.params.id}`}</Text>
  );
  /** With what `Pages` gives to its own. `isReady`: the account has loaded. */
  const pages = (isReady: boolean, props: object) => (
    <BaseNavigationContainer ref={ref} {...props}>
      {isReady ? (
        <Stack.Navigator>
          <Stack.Screen name="Home" component={() => <Text>Home</Text>} />
          <Stack.Screen name="One" component={One} />
        </Stack.Navigator>
      ) : null}
    </BaseNavigationContainer>
  );
  return { pages, push: () => ref.dispatch(real.StackActions.push("One", { id: "r" })) };
}

/** What the container of all pages is given for this person. */
async function given(whose = "ada"): Promise<object> {
  await mount(<Pages whose={whose}>{null}</Pages>);
  const { children: _, ...props } = shown?.root.findByType(NavigationContainer).props as {
    children: unknown;
  };
  await unmount();
  return props;
}

describe("the page that was open", () => {
  it("is open again after the phone has drawn the app anew", async () => {
    const { pages, push } = await realPages();
    await mount(pages(true, await given()));
    expect(said()).toContain("Home");
    await act(async () => push());
    expect(said()).toContain("One: r");
    await unmount();
    // The account loads again first, and there are no pages yet.
    const props = await given();
    await mount(pages(false, props));
    await act(async () => shown?.update(pages(true, props)));
    expect(said()).toContain("One: r");
  });

  it("is Home for whoever signs in next", async () => {
    const { pages, push } = await realPages();
    await mount(pages(true, await given()));
    await act(async () => push());
    await unmount();
    forgetInMemory();
    expect(pageInMemory("ada")).toBeUndefined();
    await mount(pages(true, await given()));
    expect(said()).toContain("Home");
  });

  it("is Home for another person, also if nothing said that the first one is gone", async () => {
    const { pages, push } = await realPages();
    await mount(pages(true, await given()));
    await act(async () => push());
    expect(said()).toContain("One: r");
    await unmount();
    await mount(pages(true, await given("ben")));
    expect(said()).toContain("Home");
  });
});

describe("what they typed", () => {
  let answer = () => {};
  function Form() {
    const form = useForm({
      name: "in-memory",
      start: { note: "" },
      check: () => null,
      save: () => new Promise<void>((resolve) => (answer = resolve)),
    });
    return (
      <>
        <TextField label="Note" value={form.values.note} onChange={(note) => form.set({ note })} />
        <Button label="Save" busy={form.busy} onPress={() => void form.submit()} />
      </>
    );
  }
  const form = (id = "ada") => (
    <SignedInAs me={{ ...ADA, id }} drafts={draftsInMemory(id)}>
      <Form />
    </SignedInAs>
  );
  const typed = () =>
    shown?.root.findAll(({ type }) => String(type) === "TextInput")[0]?.props as {
      value: string;
      onChangeText: (text: string) => void;
    };
  const save = () => shown?.root.findByProps({ label: "Save" }).props as Record<string, unknown>;

  it("is there again for the same person, and for nobody else", async () => {
    await mount(form());
    await act(async () => typed().onChangeText("Since May"));
    await unmount();
    await mount(form());
    expect(typed().value).toBe("Since May");
    await unmount();
    await mount(form("ben"));
    expect(typed().value).toBe("");
    await unmount();
    // Nor for the first one again, after someone else was here.
    await mount(form());
    expect(typed().value).toBe("");
  });

  it("is gone once they sign out", async () => {
    await mount(form());
    await act(async () => typed().onChangeText("Since May"));
    await unmount();
    forgetInMemory();
    await mount(form());
    expect(typed().value).toBe("");
  });

  it("hears an answer of the API that comes after the app was drawn anew", async () => {
    await mount(form());
    await act(async () => typed().onChangeText("Since May"));
    await act(async () => void (save().onPress as () => void)());
    expect(save().busy).toBe(true);
    await unmount();
    await mount(form());
    expect(save().busy).toBe(true);
    await act(async () => answer());
    expect(save().busy).toBe(false);
  });
});
