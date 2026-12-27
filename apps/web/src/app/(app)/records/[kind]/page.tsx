import { kindOf, titled } from "@/lib/records/page";
import { RecordList } from "@/lib/records/record-list";

type Props = { params: Promise<{ kind: string }> };

export const generateMetadata = titled("title");

export default async function Page(props: Props) {
  return <RecordList kind={await kindOf(props)} />;
}
