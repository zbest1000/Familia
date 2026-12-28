"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

import { api } from "@/lib/api";
import { deviceCopy, putDeviceCopy, removeDeviceCopy } from "@/lib/emergency/device";
import { useSession } from "@/lib/session";

/**
 * While the person uses the app on a device that has a copy of their card, brings it up to date
 * with each page. A copy of someone else goes as soon as another person signs in. Without a
 * copy it asks for nothing.
 */
export function KeepsEmergencyCopy() {
  const { user } = useSession();
  const pathname = usePathname();
  useEffect(() => {
    const copy = deviceCopy();
    if (!copy) return;
    if (copy.owner !== user.id) return removeDeviceCopy();
    void api.shownEmergencyCard().then(
      ({ card }) => {
        // It may have been removed meanwhile, here or in another tab.
        if (deviceCopy()?.owner !== user.id) return;
        if (card) putDeviceCopy({ owner: user.id, card });
        else removeDeviceCopy();
      },
      // The one from before stays, and says how old it is.
      () => undefined,
    );
  }, [pathname, user.id]);
  return null;
}
