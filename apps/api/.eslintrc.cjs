// Database access is limited to two services, so that every query of a signed-in
// user runs under row-level security. See src/common/user-db.service.ts.
const PRISMA_CLIENT = {
  name: "@prisma/client",
  importNames: ["PrismaClient"],
  message: "Query through UserDbService.run, which limits every query to one user.",
};
const SYSTEM_DB = {
  group: ["**/system-db.service", "**/system-db.module"],
  message: "Only auth/ and health/ may use the sign-in connection. Use UserDbService.run.",
};

/** @type {import("eslint").Linter.Config} */
module.exports = {
  extends: ["@familia/eslint-config/node.cjs"],
  parserOptions: {
    project: ["./tsconfig.json"],
    tsconfigRootDir: __dirname,
  },
  // Nest uses heavy decorators; relax a few rules.
  rules: {
    "@typescript-eslint/no-floating-promises": "error",
    "no-console": "off", // we use pino, but keep loose
    "no-restricted-imports": ["error", { paths: [PRISMA_CLIENT], patterns: [SYSTEM_DB] }],
  },
  overrides: [
    {
      files: ["src/auth/**/*.ts", "src/health/**/*.ts", "src/common/system-db.module.ts"],
      rules: { "no-restricted-imports": ["error", { paths: [PRISMA_CLIENT] }] },
    },
    {
      files: ["src/common/user-db.service.ts", "src/common/system-db.service.ts"],
      rules: { "no-restricted-imports": ["error", { patterns: [SYSTEM_DB] }] },
    },
    {
      // Tests also connect as the database owner, to set up and check data.
      files: ["tests/**/*.ts"],
      rules: { "no-restricted-imports": "off" },
    },
  ],
};
