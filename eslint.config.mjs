// Mistakes the compiler doesn't see (promises nobody waits for, hooks called out of order, leftovers).
// Formatting is Prettier's job (`pnpm format`), not ESLint's.
import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

// The browser's own dialogs, and what the web app uses instead (lib/confirm); plugins have whispmind.ui.<same name>.
const nativeDialogs = [
  ["confirm", "askConfirm"],
  ["alert", "showAlert"],
  ["prompt", "askText"],
];

export default tseslint.config(
  { ignores: ["**/dist/**", "**/node_modules/**", "apps/server/migrations/**", "apps/server/plugins/*/assets/**", "apps/web/public/**", "apps/desktop/src-tauri/target/**", "apps/desktop/src-tauri/gen/**", "apps/desktop/local-server/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none" }],
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-non-null-assertion": "off",
      "no-empty": ["error", { allowEmptyCatch: true }],
      "no-control-regex": "off",
      // The code's own idioms: "a && b()" and "(a(), b())" as statements, a default value assigned before a try, narrow spaces in formats.
      "@typescript-eslint/no-unused-expressions": "off",
      "no-useless-assignment": "off",
      "preserve-caught-error": "off",
      "no-irregular-whitespace": ["error", { skipStrings: true, skipTemplates: true, skipRegExps: true, skipComments: true }],
    },
  },
  {
    files: ["apps/web/src/**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
      // The macOS desktop app (WKWebView) shows none of the browser's own dialogs: confirm() returns false at once,
      // alert() shows nothing, prompt() returns null.
      "no-restricted-globals": ["error", ...nativeDialogs.map(([name, use]) => ({ name, message: `Use ${use}() from lib/confirm: the macOS desktop app shows no native dialog.` }))],
      "no-restricted-properties": [
        "error",
        ...nativeDialogs.map(([property, use]) => ({ object: "window", property, message: `Use ${use}() from lib/confirm: the macOS desktop app shows no native dialog.` })),
      ],
    },
  },
  {
    // Read by browsers of any age (see the file): nothing that came with ECMAScript 2015 or later.
    files: ["**/old-browser.js"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...[
          "ArrowFunctionExpression",
          "AssignmentPattern",
          "AwaitExpression",
          "CatchClause[param=null]",
          "ChainExpression",
          "ClassDeclaration",
          "ClassExpression",
          "ForOfStatement",
          "LogicalExpression[operator='??']",
          "ObjectPattern",
          "ArrayPattern",
          "Property[computed=true]",
          "Property[method=true]",
          "Property[shorthand=true]",
          "RestElement",
          "SpreadElement",
          "TemplateLiteral",
          "VariableDeclaration[kind!='var']",
        ].map((selector) => ({ selector, message: "Old browsers don't understand this." })),
      ],
    },
  },
  {
    // The bundled plugins' browser code runs in the web app's window, with the same limits.
    files: ["apps/server/plugins/*/client.js"],
    rules: {
      "no-restricted-globals": ["error", ...nativeDialogs.map(([name]) => ({ name, message: `Use whispmind.ui.${name}(): the macOS desktop app shows no native dialog.` }))],
      "no-restricted-properties": [
        "error",
        ...nativeDialogs.map(([property]) => ({ object: "window", property, message: `Use whispmind.ui.${property}(): the macOS desktop app shows no native dialog.` })),
      ],
    },
  },
);
