import { t } from "@familia/copy";
import { EmailAddress } from "@familia/domain";
import { codeProblem, isEmailUnavailable } from "@familia/sdk";

import { api } from "@/lib/api";
import { whyFailed } from "@/lib/why-failed";

/**
 * What to say when a code couldn't be sent. Only an email that the API refused is called
 * wrong. `again`: they are at the code already, and may have more than one email.
 */
export async function whyNotSent(
  err: unknown,
  { again, otherwise }: { again: boolean; otherwise: string },
): Promise<string> {
  if (await isEmailUnavailable(err)) return t("en", "auth.codeNotSent");
  if (codeProblem(err) === "refused") return t("en", "auth.checkEmail");
  return whyFailed(err, again ? t("en", "fresh.email.unknown") : otherwise);
}

/**
 * What to say when signing in or up with an emailed code failed. Only a code that the
 * API refused is called wrong.
 */
export function whyRefused(err: unknown): string {
  const problem = codeProblem(err);
  if (problem === "wrong_code") return t("en", "auth.wrongCode");
  if (problem === "refused") return t("en", "auth.refused");
  return whyFailed(err, t("en", "secondStep.problem.unknown"));
}

/**
 * True if there was no answer, but it worked: then this person is signed in here now.
 * The same browser may also be signed in as someone else, from before.
 */
export async function workedAnyway(err: unknown, email: string): Promise<boolean> {
  if (codeProblem(err) !== "unknown") return false;
  const user = await api.me().catch(() => null);
  const typed = EmailAddress.safeParse(email);
  return user !== null && typed.success && user.email === typed.data;
}
