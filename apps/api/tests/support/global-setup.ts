// Last line of cleanup: a test file that crashes, or whose setup times out,
// never reaches its own drop().

import { dropLeftoverTestDbs } from "./db";

export async function teardown(): Promise<void> {
  const names = await dropLeftoverTestDbs();
  if (names.length > 0) console.warn(`Dropped test databases left behind: ${names.join(", ")}`);
}
