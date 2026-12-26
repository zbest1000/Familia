"use client";

import { APP_NAME } from "@familia/copy";

import { PageFailed } from "@/lib/page-failed";

import "./globals.css";

/** When the root layout itself fails, so this replaces all of it. */
export default function GlobalError() {
  return (
    <html lang="en">
      <body>
        <title>{APP_NAME}</title>
        <PageFailed />
      </body>
    </html>
  );
}
