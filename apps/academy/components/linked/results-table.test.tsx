// eslint-disable-next-line no-restricted-imports -- React's own, not the app's server/
import { renderToStaticMarkup } from "react-dom/server"
import { expect, test } from "vitest"

import { ResultsTable } from "@/components/linked/results-table"
import type { LinkedRow } from "@/lib/linked-rows"
import { routes } from "@/lib/project-routes"
import type { ProjectState } from "@/lib/project-state"

const rowOf = (
  status: LinkedRow["status"],
  state: ProjectState
): LinkedRow => ({
  result: {
    id: "EQ-02",
    name: "Drum Peeler",
    duty: "",
    track: "AC-PD",
    problemStatement: "",
    background: "",
    facts: [],
    requirements: [],
    targets: [],
  },
  phase: routes["AC-PR-B"].phases[1]!,
  version: 1,
  status,
  isChanging: false,
  isGone: false,
  linked: { projectId: "1", title: "Peeler", code: "IGA-2026-902", state },
  mayOpen: true,
})

const wordsOf = (row: LinkedRow) =>
  renderToStaticMarkup(<ResultsTable projectId="1" rows={[row]} />)
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")

test("a finished result says so once, and one under way says how its project stands", () => {
  expect(
    wordsOf(rowOf("finished", "completed")).match(/Finished/g)
  ).toHaveLength(1)
  expect(wordsOf(rowOf("started", "setting_up"))).toMatch(
    /Started\s+Setting up/
  )
})
