// A resource from elsewhere can hold anything, also where FHIR allows only a list or a text.

const LISTS = new Set([
  ...["coding", "extension", "modifierExtension", "security", "category", "component", "item"],
  ...["answer", "condition", "note", "reaction", "manifestation", "performer", "contained"],
]);
const WORDS = new Set([
  ...["display", "reference", "valueString", "valueCode", "unit", "system", "url", "linkId"],
  ...["valueDateTime", "effectiveDateTime", "onsetDateTime", "recordedDate", "authored", "date"],
  ...["description", "severity", "text", "status"],
]);

/** Of lists and objects in each other. What is deeper is left out, as if it had no place. */
const MOST_LEVELS = 60;

/** The resource without what can't be where it is, and the paths of what was left out. */
export function tidy<T extends { resourceType: string }>(
  resource: T,
): { resource: T; wrong: string[] } {
  const wrong: string[] = [];
  const isObject = (value: unknown) => typeof value === "object" && value !== null;

  const isInPlace = (key: string, value: unknown, path: string, isRoot: boolean): boolean => {
    if (value === null) return false;
    if (LISTS.has(key)) return Array.isArray(value);
    // At the top, `text` is what a person would read of the whole resource.
    if (key === "text" && isRoot) return isObject(value);
    // Elsewhere, `code` can be a concept.
    if (key === "code" && /\.coding\[\d+\]$/.test(path)) return typeof value === "string";
    return !WORDS.has(key) || typeof value === "string";
  };
  const read = (value: unknown, path: string, level = 0): unknown => {
    if (level === MOST_LEVELS && isObject(value)) {
      wrong.push(path);
      return undefined;
    }
    if (Array.isArray(value)) {
      // An allergy's category is a list of words, and an observation's one of objects.
      const key = path.slice(path.lastIndexOf(".") + 1);
      const holdsObjects = LISTS.has(key) && key !== "category";
      const kept = value.filter((item) => (holdsObjects ? isObject(item) : item !== null));
      if (kept.length < value.length) wrong.push(path);
      return kept.map((item, i) => read(item, `${path}[${i}]`, level + 1));
    }
    if (!isObject(value)) return value;
    const entries = Object.entries(value as object).filter(([key, item]) => {
      const isKept = item === undefined || isInPlace(key, item, path, level === 0);
      if (!isKept) wrong.push(`${path}.${key}`);
      return isKept;
    });
    return Object.fromEntries(
      entries.map(([key, item]) => [key, read(item, `${path}.${key}`, level + 1)]),
    );
  };
  return { resource: read(resource, resource.resourceType) as T, wrong };
}
