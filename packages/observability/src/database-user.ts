// Startup check for services whose queries are limited by row-level security.

type Database = { $queryRawUnsafe<T>(sql: string): Promise<T> };

type Powers = {
  superuser: boolean;
  bypassesRowSecurity: boolean;
  ownsTable: boolean;
  groups: string[];
};

/** The one group role that the user of each URL belongs to. */
const GROUP = {
  DATABASE_URL: "familia_app",
  SYSTEM_DATABASE_URL: "familia_system",
  WORKER_DATABASE_URL: "familia_worker",
} as const;

// session_user is the user in the database URL, whatever role it switched to.
// It is a MEMBER of itself and of every role it can switch to, however indirect.
const POWERS = `
  SELECT
    bool_or(r.rolsuper) AS "superuser",
    bool_or(r.rolbypassrls) AS "bypassesRowSecurity",
    bool_or(EXISTS (
      SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE c.relowner = r.oid AND c.relkind IN ('r', 'p')
        AND n.nspname <> 'information_schema' AND n.nspname NOT LIKE 'pg\\_%'
    )) AS "ownsTable",
    coalesce(
      array_agg(r.rolname::text) FILTER (
        WHERE r.rolname IN ('familia_app', 'familia_system', 'familia_worker')
      ), '{}'
    ) AS "groups"
  FROM pg_roles r WHERE pg_has_role(session_user, r.oid, 'MEMBER')`;

/**
 * Throws if the connected database user is not subject to row-level security,
 * because then every query would see every person's data, or if it is the user of
 * another server, as when two URLs are swapped. `variable` is the environment
 * variable that holds the URL. The URL itself is never in the error.
 */
export async function assertRestrictedDatabaseUser(
  variable: keyof typeof GROUP,
  db: Database,
): Promise<void> {
  const [powers] = await db.$queryRawUnsafe<Powers[]>(POWERS);
  if (!powers) throw new Error(`${variable}: could not check the database user`);
  const reasons = [
    powers.superuser && "is a superuser",
    powers.bypassesRowSecurity && "can bypass row-level security",
    powers.ownsTable && "owns a table",
  ].filter(Boolean);
  if (reasons.length > 0) {
    throw new Error(
      `${variable} must use a restricted database user, but this one, or a role it belongs to, ` +
        `${reasons.join(" and ")}. See the familia_* roles in the roles migration.`,
    );
  }
  // eslint-disable-next-line security/detect-object-injection -- a fixed set of keys
  const group = GROUP[variable];
  if (powers.groups.length !== 1 || powers.groups[0] !== group) {
    throw new Error(
      `${variable} must use a database user that belongs to the role ${group}, and to no other ` +
        `familia_* role. Two database URLs may be swapped.`,
    );
  }
}
