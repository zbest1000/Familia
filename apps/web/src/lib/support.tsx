"use client";

import { t } from "@familia/copy";
import { createContext, useContext, type ReactNode } from "react";

const Address = createContext<string | null>(null);

/** Around every page. `address` is the server's SUPPORT_EMAIL, read for each request. */
export function Support({ address, children }: { address: string | null; children: ReactNode }) {
  return <Address value={address}>{children}</Address>;
}

/** Only the address: a subject or text could say something about the person's health. */
export function SupportLink() {
  const address = useContext(Address);
  if (!address) return null;
  return (
    <p className="text-sm">
      {t("en", "support.write")}{" "}
      <a href={`mailto:${address}`} className="break-words underline">
        {address}
      </a>
    </p>
  );
}
