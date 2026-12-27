export const dynamic = "force-dynamic";

/**
 * A link from before there were families. Its token goes no further: the browser keeps only
 * the address that this leads to, and no other request has it.
 */
export const GET = () =>
  new Response(null, {
    status: 303,
    headers: { Location: "/accept", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  });
