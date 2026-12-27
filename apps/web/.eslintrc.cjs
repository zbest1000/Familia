/** @type {import("eslint").Linter.Config} */
module.exports = {
  extends: ["next/core-web-vitals", "@familia/eslint-config/react.cjs"],
  rules: {
    // It would load a new page, and what someone typed is only in the memory of this one.
    "no-restricted-syntax": [
      "error",
      ...["Literal[value=/^\\//]", "TemplateLiteral[quasis.0.value.raw=/^\\//]"].map((path) => ({
        selector: `JSXOpeningElement[name.name="a"] > JSXAttribute[name.name="href"] ${path}`,
        message: "Use Link from next/link for our own pages, or NewPageLink (src/lib).",
      })),
    ],
  },
  overrides: [
    {
      // These load a new page on purpose: nothing of a sign-up or a closed account may be left.
      files: ["src/app/(auth)/signup/sign-up.tsx", "src/lib/account-closed.tsx"],
      rules: { "no-restricted-syntax": "off" },
    },
  ],
};
