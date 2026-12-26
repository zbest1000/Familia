// Startup check for services whose queries are limited by row-level security.

type Database = { $queryRawUnsafe<T>(sql: string): Promise<T> };

type Powers = { superuser: boolean; bypassesRowSecurity: boolean; ownsTable: boolean };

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
    )) AS "ownsTable"
  FROM pg_roles r WHERE pg_has_role(session_user, r.oid, 'MEMBER')`;

/**
 * Throws if the connected database user is not subject to row-level security,
 * because then every query would see every person's data. `variable` is the
 * environment variable that holds the URL. The URL itself is never in the error.
 */
export async function assertRestrictedDatabaseUser(variable: string, db: Database): Promise<void> {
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
}
