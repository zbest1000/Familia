import { type ArgumentMetadata, Injectable, type PipeTransform } from "@nestjs/common";
import { ZodError } from "zod";

const NUL = "\0";

/**
 * Refuses text that the database cannot store: any with the character U+0000, or with
 * half of a surrogate pair, such as a cut emoji. Without this, saving or looking for
 * such a text is a 500.
 *
 * Runs for every route, on JSON bodies, form fields, the query and the parameters in
 * the path, before the controller sees them. Headers need no check: Node lets
 * neither into them.
 */
@Injectable()
export class StorableTextPipe implements PipeTransform {
  transform(value: unknown, { type, data }: ArgumentMetadata): unknown {
    // "custom" is what our own code gives a controller, such as the signed-in person.
    if (type !== "custom" && hasUnstorableText(value)) {
      const message = "Text has a character that cannot be stored";
      // `data` is our own name for a parameter. No name that a caller chose goes back.
      throw new ZodError([{ code: "custom", path: data ? [data] : [], message, input: undefined }]);
    }
    return value;
  }
}

/** In any text or name inside `value`. A list and no recursion: it can be very deep. */
function hasUnstorableText(value: unknown): boolean {
  const left = [value];
  while (left.length > 0) {
    const next = left.pop();
    if (typeof next === "string") {
      if (next.includes(NUL) || hasHalfPair(next)) return true;
    } else if (typeof next === "object" && next !== null) {
      for (const [name, inner] of Object.entries(next)) left.push(name, inner);
    }
  }
  return false;
}

/** UTF-8 cannot hold half of a pair, so it comes back as another character. */
const hasHalfPair = (text: string) => Buffer.from(text, "utf8").toString("utf8") !== text;
