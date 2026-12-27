const NOT_ELSEWHERE = "[value=/^(?![a-z]+:|#)/]";

/** @type {import("eslint").Linter.Config} */
module.exports = {
  extends: ["next/core-web-vitals", "@familia/eslint-config/react.cjs"],
  rules: {
    // It would load a new page, and what someone typed is only in the memory of this one.
    "no-restricted-syntax": [
      "error",
      // Only an address that clearly leads elsewhere, or a place in the page, is let through.
      ...[
        `JSXAttribute[name.name="href"] > Literal${NOT_ELSEWHERE}`,
        `JSXAttribute[name.name="href"] > JSXExpressionContainer > Literal${NOT_ELSEWHERE}`,
        'JSXAttribute[name.name="href"] > JSXExpressionContainer > TemplateLiteral[quasis.0.value.raw=/^(?![a-z]+:|#)/]',
        'JSXAttribute[name.name="href"] > JSXExpressionContainer > :not(Literal, TemplateLiteral)',
        "JSXSpreadAttribute",
      ].map((part) => ({
        selector: `JSXOpeningElement[name.name="a"] > ${part}`,
        message: "Use Link from next/link for our own pages, or NewPageLink (src/lib).",
      })),
    ],
  },
  overrides: [
    {
      // These load a new page on purpose: nothing of a sign-up or a closed account may be left.
      files: [
        "src/app/(auth)/signup/*.tsx",
        "src/lib/account-closed.tsx",
        "src/lib/new-page-link.tsx",
      ],
      rules: { "no-restricted-syntax": "off" },
    },
  ],
};
