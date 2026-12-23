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

// The engine's modules that read the app's definition, such as its roles and
// workbooks. An app imports each through its own module of the same name,
// which loads the app's definition first, such as the ERM's
// @/server/tools/registry for @imhogen/engine/tools/registry, and
// @/server/records/validate for @imhogen/engine/records/validate.
const appAwareEngine = [
  "@imhogen/engine/tools/define-tool",
  "@imhogen/engine/tools/registry",
  "@imhogen/engine/workflow/tracks",
  "@imhogen/engine/workflow/check",
  "@imhogen/engine/workflow/workflow",
  "@imhogen/engine/permissions",
  "@imhogen/engine/records/*",
  "@imhogen/engine/notifications/*",
  "@imhogen/engine/projects/*",
]

const throughTheApp = [
  appAwareEngine,
  "Import the app's own module of the same name, such as @/server/tools/define-tool, which loads the app's definition first.",
]

const appModulesForEngine = [
  "server/tools/define-tool.ts",
  "server/tools/registry.ts",
  "server/workflow/tracks.ts",
  "server/workflow/check.ts",
  "server/workflow/workflow.ts",
  "server/permissions/permissions.ts",
  "server/notifications/notifications.ts",
  "server/notifications/raise.ts",
  "server/projects/projects.ts",
  "server/projects/waiting-for-me.ts",
  // One for each of the engine's records modules, at the same name.
  ...readdirSync(new URL("./packages/engine/src/records/", import.meta.url))
    .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
    .map((name) => `server/records/${name}`),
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
      rules: { "no-restricted-imports": forbid(throughTheApp, otherApps) },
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
          throughTheApp,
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
          throughTheApp,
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
          throughTheApp,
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
          throughTheApp,
          otherApps
        ),
      },
    })),
    // The app's own modules for the engine are the ones that import it.
    {
      files: appModulesForEngine.map((path) => `apps/${app}/${path}`),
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

// Environment variables are checked in one place, env.ts, and read from it.
// Tests, scripts, browser tests and tool configs set up their own.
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
  noReachingIntoApps,
  envFromEnvTs,
])

export default eslintConfig
