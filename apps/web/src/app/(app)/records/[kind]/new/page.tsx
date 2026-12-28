import { kindOf, titled } from "@/lib/records/page";
import { NewRecord } from "@/lib/records/record-form";

type Props = { params: Promise<{ kind: string }> };

export const generateMetadata = titled("add");

export default async function Page(props: Props) {
  return <NewRecord kind={await kindOf(props)} />;
}
