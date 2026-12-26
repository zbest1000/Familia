import { randomBytes } from "node:crypto";
import { join } from "node:path";

import { ConfigModule } from "@nestjs/config";
import ts from "typescript";

import type { Plugin, ViteUserConfig } from "vitest/config";

// Load apps/api/.env before anything reads MIGRATION_DATABASE_URL, so that the
// test files and the final cleanup all use the same server. Test processes
// inherit it. Variables that are already set win, as they do in the app.
void ConfigModule.forRoot({ envFilePath: join(__dirname, ".env") });

// Lets the cleanup in tests/support/global-setup.ts recognise the databases of
// this run. Test processes inherit it.
process.env.TEST_RUN_ID = randomBytes(4).toString("hex");

// Nest injects dependencies by the parameter types that TypeScript writes out
// as decorator metadata. Vitest's own transform (Oxc) supports that only in part:
// https://vite.dev/guide/features#emitdecoratormetadata. Where it falls short, an
// injected service would be undefined. Compile with TypeScript, as the build does.
const typescriptWithDecoratorMetadata: Plugin = {
  name: "typescript-with-decorator-metadata",
  enforce: "pre",
  transform(code, id) {
    const [fileName = id] = id.split("?");
    if (!fileName.endsWith(".ts")) return null;
    const out = ts.transpileModule(code, {
      fileName,
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        esModuleInterop: true,
        experimentalDecorators: true,
        emitDecoratorMetadata: true,
        useDefineForClassFields: true,
        sourceMap: true,
      },
    });
    return {
      code: out.outputText.replace(/\n\/\/# sourceMappingURL=.*$/, ""),
      map: out.sourceMapText ?? null,
    };
  },
};

const config: ViteUserConfig = {
  oxc: false,
  plugins: [typescriptWithDecoratorMetadata],
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
    globalSetup: ["tests/support/global-setup.ts"],
    // Each file migrates its own database, which takes a few seconds.
    hookTimeout: 60_000,
    testTimeout: 15_000,
    pool: "forks",
    maxWorkers: 2,
    env: {
      JWT_SECRET: randomBytes(32).toString("hex"),
      OTP_SECRET: randomBytes(32).toString("hex"),
      FIELD_KEYS: `test:${randomBytes(32).toString("base64")}`,
      // Empty values win over a developer's .env, so tests can never send real
      // email or write to a real storage bucket.
      AWS_ACCESS_KEY_ID: "",
      AWS_SECRET_ACCESS_KEY: "",
      SES_REGION: "",
      SES_FROM_ADDRESS: "",
      DEV_PRINT_OTP: "",
      TRUSTED_PROXY_HOPS: "",
      WEB_ORIGINS: "http://localhost:3001",
      WEB_PROXY_SECRET: "",
      S3_REGION: "",
      S3_BUCKET: "",
      S3_ENDPOINT: "",
    },
  },
};

export default config;
