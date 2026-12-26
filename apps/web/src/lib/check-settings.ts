import { proxySettings } from "@/lib/api-proxy";

/**
 * Stops the server if a setting is missing or wrong. Next.js only logs an error
 * that is thrown at startup, and would then answer every request with a 500.
 */
export function stopWithoutSettings(): void {
  try {
    proxySettings();
  } catch (err) {
    console.error((err as Error).message);
    process.exit(1);
  }
}
