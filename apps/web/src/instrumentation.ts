/** Next.js runs this once, when the server starts. */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { stopWithoutSettings } = await import("@/lib/check-settings");
    const { recordConnections } = await import("@/lib/connection-address");
    const { sendPagePolicy } = await import("@/lib/page-policy");
    stopWithoutSettings();
    recordConnections();
    sendPagePolicy();
  }
}
