// Files that are there once for each kind of phone. CI also looks for them in the real bundle.

import { expect, it } from "vitest";

import { faults, filesOfApp, splitFiles, unlike } from "../../../tools/split-files.mjs";

const inApp = (...files) => files.map((file) => `/apps/mobile/${file}`);

it("have the same extension in the app, or Metro takes the wrong one", () => {
  const files = filesOfApp();
  const names = splitFiles(files).map(([{ name }]) => name);
  // Or this would find nothing, and say that all is well.
  expect(names).toEqual(expect.arrayContaining(["src/widgets/draw", "src/lib/native-health"]));
  expect(unlike(files)).toEqual([]);
});

it("are found if one has another extension", () => {
  expect(unlike(["a/draw.ts", "a/draw.android.tsx", "b/draw.ts", "a/draw.test.tsx"])).toEqual([
    "a/draw.ts and a/draw.android.tsx need the same extension",
  ]);
  expect(unlike(["x.ios.ts", "x.native.js"])).toHaveLength(1);
  expect(unlike(["x.ts", "x.ios.ts", "x.android.ts", "y.ts", "y.tsx"])).toEqual([]);
});

it("are wrong in a bundle that has the one for other phones", () => {
  const files = ["index.js", "draw.ts", "draw.android.tsx", "all.ts", "all.native.ts"];
  const wrong = "draw.ts is in the bundle, instead of draw.android";
  const both = inApp("index.js", "draw.ts", "draw.android.tsx", "all.native.ts");
  expect(faults("android", files, both)).toEqual([wrong]);
  expect(faults("ios", files, inApp("index.js", "draw.ts", "all.native.ts"))).toEqual([]);
  expect(faults("ios", files, inApp("index.js", "all.ts"))).toHaveLength(1);
});

it("are not said to be right if the bundle names its files in another way", () => {
  expect(faults("android", ["index.js"], ["index.js"])).toHaveLength(1);
});
