import { t } from "@familia/copy";

import { SECOND_BUTTON } from "@/lib/buttons";

import type { ReactNode } from "react";

/** A message above the page, which stays until it is closed. */
export function Notice({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return (
    <aside className="border-b border-zinc-300 bg-surface2 px-4 py-3">
      <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        {children}
        <button type="button" onClick={onClose} className={SECOND_BUTTON}>
          {t("en", "notice.close")}
        </button>
      </div>
    </aside>
  );
}
