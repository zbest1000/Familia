/** Next.js runs this once, when the server starts. */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { stopWithoutSettings } = await import("@/lib/check-settings");
    stopWithoutSettings();
  }
}
