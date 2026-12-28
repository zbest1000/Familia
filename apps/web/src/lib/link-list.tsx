import { type CopyKey, t } from "@familia/copy";
import { Card } from "@familia/ui-web";
import Link from "next/link";

import type { Route } from "next";

export type LinkListItem = { href: Route; name: CopyKey; about: CopyKey };

/** Where a page leads: each with its name, and what is there. */
export function LinkList({ items }: { items: LinkListItem[] }) {
  return (
    <Card className="mt-6 !p-0">
      <ul className="divide-y divide-ink-200">
        {items.map(({ href, name, about }) => (
          <li key={href}>
            <Link href={href} className="flex min-h-11 flex-col px-4 py-3 hover:bg-ink-100">
              <span className="font-title text-lg font-semibold underline decoration-ink-300 underline-offset-4">
                {t("en", name)}
              </span>
              <span className="text-sm text-ink-600">{t("en", about)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
