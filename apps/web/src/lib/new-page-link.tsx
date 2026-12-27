import type { ReactNode } from "react";

/**
 * Loads a whole new page, where every other link of the site uses next/link. For when
 * nothing of this page may be left: it was opened for someone else, it broke, or its address
 * holds a secret. Also to and from the pages that may use the camera, which belongs to the
 * page that was loaded.
 */
export function NewPageLink({
  href,
  className,
  children,
}: {
  href: `/${string}`;
  className?: string;
  children: ReactNode;
}) {
  return (
    <a href={href} className={className}>
      {children}
    </a>
  );
}
