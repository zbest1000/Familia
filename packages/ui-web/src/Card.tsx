import clsx from "clsx";

import type { HTMLAttributes, ReactNode } from "react";

type Props = HTMLAttributes<HTMLDivElement> & {
  children: ReactNode;
};

export function Card({ children, className, ...rest }: Props) {
  return (
    <div className={clsx("card rounded-xl bg-ink-50 p-4 text-ink-900", className)} {...rest}>
      {children}
    </div>
  );
}
