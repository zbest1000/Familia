import { LIST } from "@/lib/check-ins/answers";
import { LinkList } from "@/lib/link-list";

/** For the page of all records. */
export function CheckInsLink() {
  return <LinkList items={[{ href: LIST, name: "journal.title", about: "journal.about" }]} />;
}
