import { RemoveOldTokens } from "@/lib/session";

import type { Metadata } from "next";
import type { ReactNode } from "react";

import "./globals.css";

export const metadata: Metadata = {
  title: "FAMILIA",
  description: "A privacy-first, family-centered health intelligence platform.",
  robots: { index: false, follow: false }, // pre-launch
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <RemoveOldTokens />
        {children}
      </body>
    </html>
  );
}
