"use client";

import { APP_NAME, hasDrafts } from "@familia/copy";

import { PageFailed } from "@/lib/page-failed";
import { ForTesters } from "@/lib/testers";

import "@fontsource-variable/atkinson-hyperlegible-next/wght.css";
import "@fontsource-variable/familjen-grotesk/wght.css";

import "./globals.css";

/** When the root layout itself fails, so this replaces all of it. */
export default function GlobalError() {
  return (
    <html lang="en">
      <body>
        <title>{APP_NAME}</title>
        {/* The server's TESTERS_ONLY did not get here. But a live site with drafts has it. */}
        <ForTesters only={hasDrafts()}>
          <PageFailed />
        </ForTesters>
      </body>
    </html>
  );
}
