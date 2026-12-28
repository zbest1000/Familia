import { LinkList } from "@/lib/link-list";

/** The way to the period calendar, for everyone: nothing they said about themselves decides it. */
export const CycleLink = () => (
  <LinkList items={[{ href: "/cycle", name: "cycle.title", about: "cycle.about" }]} />
);
