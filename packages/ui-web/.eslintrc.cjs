/** @type {import("eslint").Linter.Config} */
module.exports = {
  extends: ["@familia/eslint-config/react.cjs"],
  parserOptions: {
    project: ["./tsconfig.json"],
    tsconfigRootDir: __dirname,
  },
  rules: {
    "@typescript-eslint/no-floating-promises": "error",
  },
};
