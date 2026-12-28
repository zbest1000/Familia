// Database access is limited to two services, so that every query of a signed-in
// user runs under row-level security. See src/common/user-db.service.ts.
// tests/import-rules.test.ts lists what these rules must reject and allow.
const USE_RUN = "Query through UserDbService.run, which limits every query to one user.";
const SIGN_IN_ONLY =
  "Only auth/, health/ and sweep/ may use the sign-in connection. Use UserDbService.run.";
const KEEP_PRIVATE = "Use this here, but do not export it, rename it or pass it on.";

const PRISMA_CLIENT = {
  name: "@prisma/client",
  importNames: ["PrismaClient", "default"],
  message: USE_RUN,
};
// Other paths to the same package, which `paths` above does not match.
const PRISMA_SUBPATHS = { group: ["@prisma/client/*", ".prisma/**"], message: USE_RUN };
const SYSTEM_DB = {
  group: ["**/system-db.service", "**/system-db.module", "**/system-db.*.*"],
  message: SIGN_IN_ONLY,
};
const SCRIPTS = { group: ["**/scripts/*"], message: "Scripts connect as the database owner." };

// no-restricted-imports sees only `import` and `export ... from`.
const OTHER_WAYS_IN = [
  {
    selector: "ImportExpression[source.type!='Literal']",
    message: "Import a fixed name, so that the import rules can check it.",
  },
  {
    selector: "ImportExpression[source.value=/system-db|prisma/]",
    message: USE_RUN,
  },
  {
    selector: "CallExpression[callee.name='require'], TSExternalModuleReference",
    message: "Use import, so that the import rules can check it.",
  },
  {
    selector: "MemberExpression[computed=true][property.value=/^(client|db)$/]",
    message: USE_RUN,
  },
];

/** Rejects `names` anywhere but in an import, a type and the `allowed` places. */
function keepPrivate(names, source, allowed) {
  return [
    {
      selector: `:not(ImportSpecifier, TSTypeReference, ${allowed}) > Identifier[name=/^(${names})$/]`,
      message: KEEP_PRIVATE,
    },
    {
      selector: `ImportSpecifier[imported.name=/^(${names})$/]:not([local.name=/^(${names})$/])`,
      message: KEEP_PRIVATE,
    },
    {
      selector: `ImportDeclaration[source.value=${source}] > :matches(ImportNamespaceSpecifier, ImportDefaultSpecifier)`,
      message: KEEP_PRIVATE,
    },
    {
      selector: `:matches(ExportAllDeclaration, ExportNamedDeclaration)[source.value=${source}]`,
      message: KEEP_PRIVATE,
    },
  ];
}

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
    "no-restricted-imports": [
      "error",
      { paths: [PRISMA_CLIENT], patterns: [PRISMA_SUBPATHS, SYSTEM_DB, SCRIPTS] },
    ],
    "no-restricted-syntax": ["error", ...OTHER_WAYS_IN],
  },
  overrides: [
    {
      files: ["src/auth/**/*.ts", "src/health/**/*.ts", "src/sweep/**/*.ts"],
      rules: {
        "no-restricted-imports": [
          "error",
          { paths: [PRISMA_CLIENT], patterns: [PRISMA_SUBPATHS, SCRIPTS] },
        ],
        "no-restricted-syntax": [
          "error",
          ...OTHER_WAYS_IN,
          ...keepPrivate(
            "SystemDbService|SystemDbModule",
            "/system-db/",
            "Property[key.name='imports'] > ArrayExpression",
          ),
        ],
      },
    },
    {
      files: ["src/common/system-db.module.ts"],
      rules: {
        "no-restricted-imports": ["error", { paths: [PRISMA_CLIENT], patterns: [PRISMA_SUBPATHS] }],
      },
    },
    {
      // The two services make the clients.
      files: ["src/common/user-db.service.ts", "src/common/system-db.service.ts"],
      rules: {
        "no-restricted-imports": ["error", { patterns: [PRISMA_SUBPATHS, SYSTEM_DB] }],
        "no-restricted-syntax": [
          "error",
          ...OTHER_WAYS_IN,
          ...keepPrivate(
            "PrismaClient",
            "/prisma/",
            "AssignmentExpression[left.property.type='PrivateIdentifier'] > NewExpression, " +
              "ClassDeclaration[id.name='SystemDbService']",
          ),
        ],
      },
    },
    {
      // Run by hand as the database owner, for all people at once. The API doesn't use them.
      files: ["src/scripts/**/*.ts"],
      rules: {
        "no-restricted-imports": ["error", { patterns: [PRISMA_SUBPATHS, SYSTEM_DB] }],
      },
    },
    {
      // Tests also connect as the database owner, to set up and check data.
      files: ["tests/**/*.ts"],
      rules: { "no-restricted-imports": "off", "no-restricted-syntax": "off" },
    },
  ],
};
