import { readdirSync } from "node:fs"

import { defineConfig, globalIgnores } from "eslint/config"
import nextVitals from "eslint-config-next/core-web-vitals"
import nextTs from "eslint-config-next/typescript"

// One ESLint config for the whole repository, with rules per folder. Who may
// use whom is in docs/MONOREPO/_.md and docs/ARCHITECTURE/_.md.

const folders = (path) =>
  readdirSync(new URL(path, import.meta.url), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)

const apps = folders("./apps/")

const ermWorkbooks = folders("./apps/erm/workbooks/").filter((name) =>
  /^wb\d+$/.test(name)
)

// With one app there is no other app to keep away from, so empty groups drop.
const forbid = (...allGroups) => {
  const groups = allGroups.filter(([group]) => group.length > 0)

  return groups.length === 0 ? "off" : forbidGroups(groups)
}

const forbidGroups = (groups) => [
  "error",
  {
    patterns: groups.map(([group, message]) => ({
      // "@/db" has no trailing path, so each folder is also matched on its own.
      group: [
        ...new Set(
          group.flatMap((pattern) => [pattern, pattern.replace(/\/\*\*$/, "")])
        ),
      ],
      message,
    })),
  },
]

const appPackages = (names) => [
  names.flatMap((name) => [`@imhogen/${name}`, `@imhogen/${name}/**`]),
  "An app is never imported. Move what is shared to packages/.",
]

// Within an app: db/ uses nothing, server/ uses db/ and lib/, components/ use
// lib/, and a workbook never uses another workbook. Each rule also keeps the
// app away from every other app.
const appRules = (app) => {
  const otherApps = appPackages(apps.filter((name) => name !== app))
  const inApp = (folder) => [`apps/${app}/${folder}/**/*.{ts,tsx}`]
  const workbooks = app === "erm" ? ermWorkbooks : []

  return [
    {
      files: [`apps/${app}/**/*.{ts,tsx}`],
      rules: { "no-restricted-imports": forbid(otherApps) },
    },
    {
      files: inApp("db"),
      rules: {
        "no-restricted-imports": forbid(
          [
            [
              "**/server/**",
              "**/workbooks/**",
              "**/components/**",
              "**/app/**",
              "**/lib/**",
            ],
            "db/ uses nothing else in the project.",
          ],
          otherApps
        ),
      },
    },
    {
      files: inApp("server"),
      rules: {
        "no-restricted-imports": forbid(
          [
            ["**/workbooks/**", "**/app/**", "**/components/**"],
            "server/ may only use db/ and lib/.",
          ],
          otherApps
        ),
      },
    },
    {
      files: inApp("components"),
      rules: {
        "no-restricted-imports": forbid(
          [
            ["**/db/**", "**/server/**", "**/workbooks/**", "**/app/**"],
            "components/ may only use lib/.",
          ],
          otherApps
        ),
      },
    },
    ...workbooks.map((workbook) => ({
      files: inApp(`workbooks/${workbook}`),
      rules: {
        "no-restricted-imports": forbid(
          [
            workbooks.flatMap((other) =>
              other === workbook ? [] : [`**/workbooks/${other}/**`]
            ),
            "A workbook never uses another workbook. Move shared code to server/ or components/.",
          ],
          [["**/app/**"], "workbooks/ never uses app/."],
          otherApps
        ),
      },
    })),
  ]
}

// A relative path can still reach into another app's folder, from a package
// into an app, or from one workbook into another.
const noReachingIntoApps = {
  files: ["**/*.{ts,tsx,js,mjs}"],
  rules: {
    "import/no-restricted-paths": [
      "error",
      {
        zones: [
          ...apps.map((app) => ({
            target: `./apps/${app}`,
            from: "./apps",
            except: [`./${app}`],
            message:
              "An app never uses another app. Move what is shared to packages/.",
          })),
          {
            target: "./packages",
            from: "./apps",
            message: "A package never uses an app.",
          },
          ...ermWorkbooks.map((workbook) => ({
            target: `./apps/erm/workbooks/${workbook}`,
            from: ermWorkbooks
              .filter((other) => other !== workbook)
              .map((other) => `./apps/erm/workbooks/${other}`),
            message:
              "A workbook never uses another workbook. Move shared code to server/ or components/.",
          })),
        ],
      },
    ],
  },
}

const packageRules = {
  files: ["packages/**/*.{ts,tsx}"],
  rules: { "no-restricted-imports": forbid(appPackages(apps)) },
}

// The engine runs on the server and in jobs, so it never uses the UI package.
const engineRules = {
  files: ["packages/engine/**/*.{ts,tsx}"],
  rules: {
    "no-restricted-imports": forbid(appPackages(apps), [
      ["@imhogen/ui", "@imhogen/ui/**"],
      "The engine never uses packages/ui.",
    ]),
  },
}

// Engine code runs on the server and in jobs, never on a screen. A screen may
// read the engine's types (`import type`) and use its pure helpers, which hold
// nothing but rules and types: the field helpers, the placeholders and the
// running-number formats. This stands in for `import "server-only"`, which
// the seed script and Vitest cannot load.
const screenSafeEngine = [
  /^@imhogen\/engine\/fields\/[^/]+$/,
  /^@imhogen\/engine\/tools\/placeholders$/,
  /^@imhogen\/engine\/numbering\/sequences$/,
]

const engineTypesOnly = {
  meta: {
    type: "problem",
    schema: [
      {
        type: "object",
        properties: { clientFilesOnly: { type: "boolean" } },
        additionalProperties: false,
      },
    ],
    messages: {
      typesOnly:
        'A screen never runs engine code: use "import type" from {{from}}, or a pure helper from @imhogen/engine/fields/*.',
    },
  },
  create(context) {
    const [{ clientFilesOnly = false } = {}] = context.options

    const isClient = context.sourceCode.ast.body.some(
      (node) => node.directive === "use client"
    )

    if (clientFilesOnly && !isClient) {
      return {}
    }

    // The module a source names: a string, or a template with nothing worked
    // out in it. A dynamic import of a worked-out name names no module to
    // check.
    const moduleOf = (source) => {
      if (source?.type === "Literal") {
        return String(source.value)
      }

      if (
        source?.type === "TemplateLiteral" &&
        source.expressions.length === 0
      ) {
        return source.quasis[0].value.cooked ?? ""
      }

      return ""
    }

    const check = (node, typeOnly) => {
      const from = moduleOf(node.source)

      if (
        !/^@imhogen\/engine(\/|$)/.test(from) ||
        screenSafeEngine.some((safe) => safe.test(from)) ||
        typeOnly
      ) {
        return
      }

      context.report({ node, messageId: "typesOnly", data: { from } })
    }

    return {
      ImportDeclaration: (node) => check(node, node.importKind === "type"),
      ExportNamedDeclaration: (node) => check(node, node.exportKind === "type"),
      ExportAllDeclaration: (node) => check(node, node.exportKind === "type"),
      ImportExpression: (node) => check(node, false),
    }
  },
}

const imhogen = { rules: { "engine-types-only": engineTypesOnly } }

// packages/ui never runs engine code, and neither does an app's "use client"
// file, which runs in the browser.
const screensUseEngineTypes = [
  { plugins: { imhogen } },
  {
    files: ["packages/ui/**/*.{ts,tsx}"],
    rules: { "imhogen/engine-types-only": "error" },
  },
  {
    files: ["apps/*/**/*.{ts,tsx}"],
    rules: {
      "imhogen/engine-types-only": ["error", { clientFilesOnly: true }],
    },
  },
]

// Environment variables are checked in one place, env.ts, and read from it.
// Tests, scripts, browser tests and tool configs set up their own.
// instrumentation.ts reads NEXT_RUNTIME, which Next.js fills in as it builds.
const envFromEnvTs = {
  files: ["apps/*/**/*.{ts,tsx}"],
  ignores: [
    "apps/*/env.ts",
    "apps/*/**/*.test.{ts,tsx}",
    "apps/*/e2e/**",
    "apps/*/scripts/**",
    "apps/*/*.config.ts",
    "apps/*/vitest.*.ts",
    "apps/*/db/testing.ts",
    "apps/*/instrumentation.ts",
  ],
  rules: {
    "no-restricted-properties": [
      "error",
      {
        object: "process",
        property: "env",
        message: 'Read it from env.ts: import { env } from "@/env".',
      },
    ],
  },
}

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    settings: {
      next: { rootDir: apps.map((app) => `apps/${app}/`) },
    },
  },
  globalIgnores([
    // Default ignores of eslint-config-next, in every app:
    "**/.next/**",
    "**/out/**",
    "**/build/**",
    "**/next-env.d.ts",
    // Agent/skill tooling, not app source:
    ".agent/**",
    ".agents/**",
    ".claude/**",
    ".codex/**",
    ".continue/**",
    ".cursor/**",
    ".gemini/**",
    ".opencode/**",
    ".pi/**",
    ".roo/**",
    ".windsurf/**",
    "tools/oxlint/anti-slop/**",
  ]),
  ...apps.flatMap(appRules),
  packageRules,
  engineRules,
  ...screensUseEngineTypes,
  noReachingIntoApps,
  envFromEnvTs,
])

export default eslintConfig
