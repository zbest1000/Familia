import { recordOf, titled } from "@/lib/records/page";
import { RecordPage } from "@/lib/records/record-page";

type Props = { params: Promise<{ kind: string; id: string }> };

export const generateMetadata = titled("one");

export default async function Page(props: Props) {
  return <RecordPage {...await recordOf(props)} />;
}
