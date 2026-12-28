import { LinkList } from "@/lib/link-list";

/** On the Records page. */
export const TimelineLink = () => (
  <LinkList
    items={[{ href: "/records/timeline", name: "timeline.title", about: "timeline.about" }]}
  />
);
