import type { RecordKind } from "@/lib/records/kinds";
import type { Route } from "next";

export const CONNECT_PAGE: Route = "/records/connect";
/** To which the other systems send people back. The API has it too: RETURN_PATH. */
export const RETURN_PAGE: Route = "/records/connect/return";
export const CHECK_PAGE: Route = "/records/connect/check";
export const checkPage = (kind: RecordKind, id: string): Route => `${CHECK_PAGE}/${kind}/${id}`;
