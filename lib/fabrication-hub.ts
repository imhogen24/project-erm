// D8, Master Fabrication Database: the company-wide fabrication page, read
// by role from the permission matrix's "D8" row.
export const FABRICATION_HUB = "D8"

// A machine's statuses, as stored (db/schema/fabrication.ts), in the order
// the pick list offers them.
export const workCellStatusOrder = ["in_use", "idle"] as const

export type WorkCellStatus = (typeof workCellStatusOrder)[number]

// How each machine status reads, in the order the pick list offers them.
export const workCellStatusNames: Record<WorkCellStatus, string> = {
  in_use: "In Use",
  idle: "Idle",
}

// What a machine with no project shows in its Assigned Project.
export const NO_PROJECT = "None"
