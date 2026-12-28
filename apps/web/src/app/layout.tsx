import { APP_NAME, t } from "@familia/copy";
import { testersOnly } from "@familia/domain";
import { headers } from "next/headers";

import { FocusNewPage } from "@/lib/navigation";
import { requirePagePolicy } from "@/lib/page-policy";
import { ForgetsInvitation, RemoveOldTokens } from "@/lib/session";
import { Support } from "@/lib/support";
import { supportAddress } from "@/lib/support-address";
import { ForTesters } from "@/lib/testers";

import type { Metadata } from "next";
import type { ReactNode } from "react";

import "@fontsource-variable/atkinson-hyperlegible-next/wght.css";
import "@fontsource-variable/familjen-grotesk/wght.css";

import "./globals.css";

export const metadata: Metadata = {
  // Each page gives its own title, in a layout of its own because pages run in the browser.
  title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
  description: t("en", "landing.intro"),
  robots: { index: false, follow: false }, // pre-launch
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Reading the headers also makes every page rendered per request. One rendered
  // at build time would have no nonce, and the browser would refuse its scripts.
  requirePagePolicy(await headers());
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <RemoveOldTokens />
        <ForgetsInvitation />
        <FocusNewPage />
        <ForTesters only={testersOnly(process.env.TESTERS_ONLY)}>
          <Support address={supportAddress()}>{children}</Support>
        </ForTesters>
      </body>
    </html>
  );
}
