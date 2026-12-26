// Settings that more than one server needs, checked when it starts. An error names the
// setting and never its value: most of these values hold a password.

type Env = Record<string, string | undefined>;

/**
 * True if unsafe settings must stop the server. Only NODE_ENV=development and
 * NODE_ENV=test are relaxed: anything else, such as "prod" or no value at all,
 * may be a live system with a mistake in its settings.
 */
export const mustBeSafe = (env: Env): boolean =>
  !["development", "test"].includes(env.NODE_ENV ?? "");

function refuse(problem: string): never {
  throw new Error(`Refusing to start: ${problem}`);
}

/**
 * REDIS_URL, in a form that no library misreads. Outside development it must be set.
 *
 * ioredis reads it with Node's old parser. For an address that it finds odd, such as one
 * with a "/" in the password, that parser prints all of it, or takes part of the password
 * for the server's name, which is then logged. So nothing odd gets that far.
 */
export function redisUrl(env: Env): string {
  const value = env.REDIS_URL?.trim();
  if (!value) {
    if (mustBeSafe(env)) refuse("REDIS_URL must be set");
    return "redis://localhost:6379";
  }
  const url = URL.canParse(value) ? new URL(value) : null;
  if (
    !url ||
    !["redis:", "rediss:"].includes(url.protocol) ||
    !/^([\w.-]+|\[[\da-f:.]+\])$/i.test(url.hostname) ||
    !/^\/?\d*$/.test(url.pathname) ||
    /[@#]/.test(url.search + url.hash) ||
    !canDecode(url.username) ||
    !canDecode(url.password)
  ) {
    refuse(
      "REDIS_URL must look like rediss://user:password@host:6379. " +
        "In the password, write characters such as / ? # % @ in their %XX form",
    );
  }
  // With the characters that the old parser would trip over in their %XX form.
  return url.href;
}

function canDecode(text: string): boolean {
  try {
    decodeURIComponent(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Stops a server that has no complete S3 settings, because it would keep people's
 * documents in a folder that is lost with its container. In development it may.
 */
export function assertStorageSettings(env: Env): void {
  if (!mustBeSafe(env)) return;
  const missing = ["S3_REGION", "S3_BUCKET", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY"].filter(
    (name) => !env[name], // eslint-disable-line security/detect-object-injection -- fixed names
  );
  if (missing.length > 0) refuse(`file storage needs ${missing.join(", ")}`);
  // Both servers take these for the example values, and would use a folder.
  if (env.AWS_ACCESS_KEY_ID === "test" && env.AWS_SECRET_ACCESS_KEY === "test" && !env.S3_ENDPOINT)
    refuse("AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY are the example values");
}
