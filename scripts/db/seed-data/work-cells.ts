import type { WorkCellStatus } from "@/db/schema"

import { INSPECTIONS_PROJECT, WORK_ORDER_SUBMITTED_PROJECT } from "./projects"

// The shop's machines on the fabrication page (D8), kept by the Workshop
// Supervisor: two working on projects in fabrication, one idle.
export const seedWorkCells: {
  name: string
  status: WorkCellStatus
  project?: string
}[] = [
  {
    name: "Heavy Welding Bay 1",
    status: "in_use",
    project: INSPECTIONS_PROJECT,
  },
  {
    name: "CNC Plasma Table",
    status: "in_use",
    project: WORK_ORDER_SUBMITTED_PROJECT,
  },
  { name: "Press Brake 2", status: "idle" },
]
