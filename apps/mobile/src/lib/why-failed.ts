import { t } from "@familia/copy";
import { TEXT_LIMITS } from "@familia/domain";
import { codeProblem, isEmailUnavailable, mayHaveWorked, waitAfter } from "@familia/sdk";

// What to say when something didn't work. As on the website.

/** When to try again if there were too many requests, or else `otherwise`. */
export function whyFailed(err: unknown, otherwise: string): string {
  const seconds = waitAfter(err);
  return seconds === null ? otherwise : t("en", "wait.seconds", { seconds });
}

/**
 * The same for a form that they can save again. If no answer came, nobody knows whether it was
 * saved, and it says `unsure`.
 */
export const whyNotSurelySaved = (
  err: unknown,
  { failed, unsure }: { failed: string; unsure: string },
): string => (mayHaveWorked(err) ? unsure : whyFailed(err, failed));

/** In place of `whyFailed` where no answer came at all: it is their connection, and not our server. */
export const whyNoAnswer = (
  err: unknown,
  { failed, offline }: { failed: string; offline: string },
) =>
  mayHaveWorked(err) && !(err instanceof Error && "response" in err)
    ? offline
    : whyFailed(err, failed);

/** When a code couldn't be sent. `again`: they are at the code already. */
export async function whyNotSent(
  err: unknown,
  { again, otherwise }: { again: boolean; otherwise: string },
): Promise<string> {
  if (await isEmailUnavailable(err)) return t("en", "auth.codeNotSent");
  if ((await codeProblem(err)) === "refused") return t("en", "auth.checkEmail");
  return whyFailed(err, again ? t("en", "fresh.email.unknown") : otherwise);
}

/** When signing in failed. Only a code that the API refused is called wrong. */
export async function whyRefused(err: unknown): Promise<string> {
  const problem = await codeProblem(err);
  if (problem === "wrong_code") return t("en", "auth.wrongCode");
  if (problem === "refused") return t("en", "auth.refused");
  return whyFailed(err, t("en", "secondStep.problem.unknown"));
}

/** What to say if a text is longer than fits. Null if it fits. */
export function whyTooLong(
  label: string,
  text: string,
  field: keyof typeof TEXT_LIMITS,
): string | null {
  // eslint-disable-next-line security/detect-object-injection -- a fixed set of names
  const limit = TEXT_LIMITS[field];
  const { length } = text.trim();
  if (length <= limit) return null;
  const name = label.replace(/ \(.*\)$/, "");
  return t("en", "form.tooLong", { label: name, limit, length });
}
