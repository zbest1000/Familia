import { APP_NAME, t } from "@familia/copy";

import { familyOn } from "@/lib/family";
import { EmptiedForm } from "@/lib/session";

import { SignUp } from "./sign-up";

import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  // The template again, because the one of the root layout ends with a title here.
  title: { default: t("en", "signup.title"), template: `%s · ${APP_NAME}` },
};

export default function SignUpLayout({ children }: { children: ReactNode }) {
  return (
    <EmptiedForm>
      {/* The last step is the family. */}
      <SignUp steps={familyOn() ? 4 : 3}>{children}</SignUp>
    </EmptiedForm>
  );
}
