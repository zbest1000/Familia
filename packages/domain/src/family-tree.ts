import type { RelationshipAnswer } from "./family.js";

// Where people stand in a family tree, seen from one person. It goes only by what that person
// said about each of the others, because nobody may learn what two others said to each other.
// So it never says whose parent a grandparent is, or whose child a cousin is.

/** The groups of the tree, from the oldest generation to the youngest. */
const GENERATIONS = [
  ["grandparents"],
  ["parents", "aunts_uncles"],
  ["partners", "siblings", "cousins"],
  ["children", "nieces_nephews"],
  ["grandchildren"],
] as const;
/** The one that the person is in themselves. */
const MINE = 2;

export type TreeGroup = (typeof GENERATIONS)[number][number];
/** `others`: close, but no generation follows from it. `unplaced`: there is no answer to go by. */
export type TreePlace = TreeGroup | "others" | "unplaced";

const PLACES: Record<RelationshipAnswer, TreePlace> = {
  parent: "parents",
  adoptive_parent: "parents",
  step_parent: "parents",
  foster_parent: "parents",
  child: "children",
  adopted_child: "children",
  step_child: "children",
  foster_child: "children",
  sibling: "siblings",
  half_sibling: "siblings",
  cousin: "cousins",
  aunt_uncle: "aunts_uncles",
  niece_nephew: "nieces_nephews",
  grandparent: "grandparents",
  grandchild: "grandchildren",
  spouse: "partners",
  partner: "partners",
  // A guardian can be an older sister, and someone who gets care can be a parent.
  guardian: "others",
  legal_dependent: "others",
  caregiver: "others",
  care_recipient: "others",
  custom: "others",
  not_said: "unplaced",
  not_sure: "unplaced",
};

/** Where someone stands who is `type` to this person. */
export const placeInTree = (type: RelationshipAnswer | null): TreePlace =>
  // eslint-disable-next-line security/detect-object-injection -- one of a fixed set of answers
  type === null ? "unplaced" : PLACES[type];

type Answered = {
  /** What they are to this person, as this person said it. */
  mine: RelationshipAnswer | null;
};
export type FamilyTree<T> = {
  /** Without those that have nobody, except the person's own. */
  generations: { isMine: boolean; groups: { group: TreeGroup; people: T[] }[] }[];
  others: T[];
  unplaced: T[];
};

/** Everyone is in it once, and in each group in the order that they came in. */
export function familyTree<T extends Answered>(people: readonly T[]): FamilyTree<T> {
  const at = (place: TreePlace) => people.filter(({ mine }) => placeInTree(mine) === place);
  return {
    generations: GENERATIONS.map((groups, i) => ({
      isMine: i === MINE,
      groups: groups
        .map((group) => ({ group, people: at(group) }))
        .filter((one) => one.people.length > 0),
    })).filter(({ isMine, groups }) => isMine || groups.length > 0),
    others: at("others"),
    unplaced: at("unplaced"),
  };
}

/**
 * Whether what the two said can't both be right, as when each says that the other is their
 * child. `suggested` is what `mine` would be, going by the other person's answer. Two words for
 * the same place, such as "parent" and "adoptive parent", are no reason to ask again.
 */
export function answersClash(
  mine: RelationshipAnswer | null,
  suggested: RelationshipAnswer | null,
): boolean {
  const [one, other] = [placeInTree(mine), placeInTree(suggested)];
  const isInTree = (place: TreePlace) => place !== "others" && place !== "unplaced";
  return isInTree(one) && isInTree(other) && one !== other;
}
