"use client";

import { APP_NAME } from "@familia/copy";

import { PageFailed } from "@/lib/page-failed";

import "./globals.css";

/** When the root layout itself fails, so this replaces all of it. */
export default function GlobalError({ reset }: { reset: () => void }) {
  return (
    <html lang="en">
      <body>
        <title>{APP_NAME}</title>
        <PageFailed reset={reset} />
      </body>
    </html>
  );
}
