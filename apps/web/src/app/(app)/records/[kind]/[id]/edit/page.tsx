import { recordOf, titled } from "@/lib/records/page";
import { EditRecord } from "@/lib/records/record-form";

type Props = { params: Promise<{ kind: string; id: string }> };

export const generateMetadata = titled("edit");

export default async function Page(props: Props) {
  return <EditRecord {...await recordOf(props)} />;
}
