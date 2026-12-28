import { expect, it } from "vitest";

import { answersClash, familyTree, placeInTree, RelationshipAnswer } from "../src/index.js";

const person = (mine: RelationshipAnswer | null, name: string = mine ?? "nothing") => ({
  mine,
  name,
});

it("has everyone once, whatever was said about them", () => {
  const people = [null, ...RelationshipAnswer.options].map((type) => person(type));
  const { generations, others, unplaced } = familyTree(people);
  const placed = generations.flatMap(({ groups }) => groups.flatMap((g) => g.people));
  const all = [...placed, ...others, ...unplaced];
  expect(all).toHaveLength(people.length);
  expect(new Set(all)).toEqual(new Set(people));
});

it("goes from the oldest generation to the youngest, with the person's own in the middle", () => {
  const { generations } = familyTree([
    person("grandchild"),
    person("niece_nephew"),
    person("step_child"),
    person("cousin"),
    person("half_sibling"),
    person("spouse"),
    person("aunt_uncle"),
    person("foster_parent"),
    person("grandparent"),
  ]);
  expect(generations.map(({ groups }) => groups.map(({ group }) => group))).toEqual([
    ["grandparents"],
    ["parents", "aunts_uncles"],
    ["partners", "siblings", "cousins"],
    ["children", "nieces_nephews"],
    ["grandchildren"],
  ]);
  expect(generations.map(({ isMine }) => isMine)).toEqual([false, false, true, false, false]);
});

it("leaves out generations with nobody, but never the person's own", () => {
  expect(familyTree([])).toEqual({
    generations: [{ isMine: true, groups: [] }],
    others: [],
    unplaced: [],
  });
  expect(familyTree([person("grandchild")]).generations).toEqual([
    { isMine: true, groups: [] },
    { isMine: false, groups: [{ group: "grandchildren", people: [person("grandchild")] }] },
  ]);
});

it("keeps the order of the people in a group", () => {
  const two = [person("adoptive_parent", "B"), person("parent", "A")];
  expect(familyTree(two).generations[0]?.groups[0]?.people).toEqual(two);
});

it("places nobody by a guess", () => {
  for (const type of [null, "not_sure", "not_said"] as const) {
    expect(placeInTree(type)).toBe("unplaced");
  }
  for (const type of ["guardian", "caregiver", "care_recipient", "custom"] as const) {
    expect(placeInTree(type)).toBe("others");
  }
});

it.each([
  ["child", "parent", true], // each said that the other is their child
  ["sibling", "cousin", true],
  ["parent", "adoptive_parent", false],
  ["parent", "parent", false],
  ["guardian", "aunt_uncle", false],
  ["sibling", null, false],
  [null, "sibling", false],
  ["not_said", "sibling", false],
] as const)("%s and %s clash: %s", (mine, suggested, clash) => {
  expect(answersClash(mine, suggested)).toBe(clash);
});
