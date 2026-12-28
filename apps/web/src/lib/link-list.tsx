import { type CopyKey, t } from "@familia/copy";
import { Card } from "@familia/ui-web";
import Link from "next/link";

import { GO_ON, Icon } from "@/lib/record-looks";

import type { Route } from "next";

export type LinkListItem = { href: Route; name: CopyKey; about: CopyKey };

/** Where a page leads: each with its name, and what is there. */
export function LinkList({ items }: { items: LinkListItem[] }) {
  return (
    <Card className="mt-6 !p-0">
      <ul className="divide-y divide-ink-200">
        {items.map(({ href, name, about }) => (
          <li key={href}>
            <Link
              href={href}
              className="flex min-h-11 items-center justify-between gap-3 px-4 py-3 hover:bg-ink-50"
            >
              <span className="min-w-0">
                <span className="block text-lg font-medium">{t("en", name)}</span>
                <span className="block text-sm text-ink-600">{t("en", about)}</span>
              </span>
              <Icon lines={GO_ON} className="text-ink-400" />
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
