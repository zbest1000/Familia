import { t } from "@familia/copy";

import { emailToRead } from "../lib/email";
import { SUPPORT_EMAIL, writeToSupport } from "../lib/website";
import { Button } from "../ui";

/** Writes to support, with the address to read, for a phone without an email app. */
export const SupportLink = () => (
  <Button
    look="quiet"
    role="link"
    label={t("en", "phone.acct.support.to", { email: emailToRead(SUPPORT_EMAIL) })}
    accessibilityLabel={t("en", "phone.acct.support.to", { email: SUPPORT_EMAIL })}
    onPress={() => void writeToSupport()}
  />
);
