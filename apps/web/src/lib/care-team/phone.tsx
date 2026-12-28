import { t } from "@familia/copy";
import { phoneLink } from "@familia/domain";

/** A phone number that calls when it is tapped, or only the text if it isn't clear what to dial. */
export function Phone({ phone }: { phone: string }) {
  const href = phoneLink(phone);
  if (!href) return <span className="[overflow-wrap:anywhere]">{phone}</span>;
  return (
    <a
      // eslint-disable-next-line no-restricted-syntax -- a tel: address, for the phone
      href={href}
      className="inline-flex min-h-11 items-center font-medium underline [overflow-wrap:anywhere]"
    >
      <span className="min-w-0">{t("en", "careTeam.phone.call", { phone })}</span>
    </a>
  );
}
