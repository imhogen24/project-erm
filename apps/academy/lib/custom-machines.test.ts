import { expect, it } from "vitest"

import { customMachinesOf } from "@/lib/custom-machines"
import type { ProjectResult, ResultStatus } from "@/lib/linked-rows"

const linked: NonNullable<ProjectResult["linked"]> = {
  projectId: "00000000-0000-4000-8000-0000000004e3",
  title: "A guarded peeler",
  code: "IGA-2026-460",
  state: "ready",
}

const resultOf = (
  status: ResultStatus,
  project?: ProjectResult["linked"]
): ProjectResult => ({
  result: {
    id: "EQ-02",
    name: "Abrasive Drum Peeler",
    duty: "Peel",
    track: "AC-PD",
    problemStatement: "It peels.",
    background: "It peels.",
    facts: [],
    requirements: [],
    targets: [],
  },
  phase: { number: 4, name: "Equipment", gate: "PG-4", workbook: "03D" },
  version: 1,
  status,
  isChanging: false,
  isGone: false,
  ...(project && { linked: project }),
})

it.each([
  ["started", linked, "Linked", "A guarded peeler, IGA-2026-460"],
  ["finished", linked, "Finished", "A guarded peeler, IGA-2026-460"],
  ["waiting", undefined, "Waiting list", "-"],
] as const)(
  "a machine that is %s is shown with its status and project, never with an address",
  (status, project, shown, named) => {
    const machines = customMachinesOf([resultOf(status, project)])

    expect(machines).toEqual([
      {
        machine: "EQ-02",
        name: "Abrasive Drum Peeler",
        from: "P4",
        status: shown,
        project: named,
      },
    ])
    expect(JSON.stringify(machines)).not.toContain(linked.projectId)
  }
)
