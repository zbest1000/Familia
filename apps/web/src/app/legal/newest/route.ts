import { TEXTS } from "@/lib/legal-texts";

export const dynamic = "force-dynamic";

/** For a page that was opened before a text changed, and has the old one. */
export const GET = () => Response.json(TEXTS, { headers: { "Cache-Control": "no-store" } });
