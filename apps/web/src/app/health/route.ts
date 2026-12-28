export const dynamic = "force-dynamic";

/** The address of this page before each kind of record had its own. */
export const GET = () =>
  new Response(null, { status: 307, headers: { Location: "/records/conditions" } });
