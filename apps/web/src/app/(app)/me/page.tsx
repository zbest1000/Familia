"use client";

import { t } from "@familia/copy";
import { Heading } from "@familia/ui-web";

import { LinkList, type LinkListItem } from "@/lib/link-list";
import { useSession } from "@/lib/session";
import { SignOutButton } from "@/lib/sign-out-button";
import { SupportLink } from "@/lib/support";

const MY_HEALTH: LinkListItem[] = [
  { href: "/me/profile", name: "profile.title", about: "me.profile.about" },
  { href: "/me/health", name: "health.title", about: "me.health.about" },
  { href: "/me/checkups", name: "checkups.title", about: "checkups.link" },
  { href: "/cycle", name: "cycle.title", about: "cycle.about" },
  { href: "/me/weeks", name: "pregnancy.title", about: "pregnancy.link.about" },
  { href: "/me/emergency", name: "emergency.title", about: "emergency.about" },
  { href: "/me/reminders", name: "reminders.title", about: "reminders.about" },
];
/** Who sees what. */
const WITH_OTHERS: LinkListItem[] = [
  { href: "/me/doctor", name: "doctor.title", about: "doctor.about" },
  { href: "/me/guardian", name: "teen.mine.title", about: "teen.mine.about" },
];
const MY_ACCOUNT: LinkListItem[] = [
  { href: "/me/privacy", name: "privacy.title", about: "me.privacy.about" },
  { href: "/me/security", name: "me.security", about: "secondStep.title" },
  { href: "/me/sessions", name: "me.devices", about: "me.devices.about" },
  { href: "/audit", name: "nav.activity", about: "me.activity.about" },
];

/** Before the others there, and only with family features on. */
const MY_SHARING: LinkListItem = {
  href: "/family/sharing",
  name: "sharing.title",
  about: "sharing.about",
};

export default function MePage() {
  const { signOut, familyEnabled } = useSession();
  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <Heading level={1}>{t("en", "nav.me")}</Heading>
      <LinkList items={MY_HEALTH} />
      <LinkList items={familyEnabled ? [MY_SHARING, ...WITH_OTHERS] : WITH_OTHERS} />
      <LinkList items={MY_ACCOUNT} />
      <Heading level={2} className="mb-1 mt-8 !text-xl">
        {t("en", "support.title")}
      </Heading>
      <SupportLink />
      <div className="mt-8">
        <SignOutButton signOut={signOut} />
      </div>
    </main>
  );
}
