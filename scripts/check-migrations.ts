// A pull request adds at most one migration to each app. Migrations are
// numbered in order, so two open branches that each add one clash; a branch
// with several clashes with every other.
//
//   bun scripts/check-migrations.ts [base]
//
// Compares this branch with base (origin/main by default). CI passes HEAD^1:
// the pull request's merge commit has main as its first parent.
import { execFileSync } from "node:child_process"

const base = process.argv[2] ?? "origin/main"

const added = execFileSync(
  "git",
  [
    "diff",
    "--name-only",
    "--diff-filter=A",
    `${base}...HEAD`,
    "--",
    "apps/*/db/migrations/*.sql",
  ],
  { encoding: "utf8" }
)
  .split("\n")
  .filter(Boolean)

const byApp = Map.groupBy(added, (file) => file.split("/")[1])

const tooMany = [...byApp].filter(([, files]) => files.length > 1)

for (const [app, files] of tooMany) {
  console.error(
    `apps/${app} adds ${files.length} migrations; a pull request adds at most one:\n${files.map((file) => `  ${file}`).join("\n")}\nMerge them into one: delete them, then run (cd apps/${app} && bun run db:generate) once.`
  )
}

if (tooMany.length > 0) {
  process.exit(1)
}

console.log(
  `Migrations added: ${added.length === 0 ? "none" : added.join(", ")}`
)
