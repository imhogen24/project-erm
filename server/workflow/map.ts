import type { ProjectStatus, ServiceTrack } from "@/db/schema"
import type { Workbook } from "@/server/tools/define-tool"

// The tools whose records must be locked first: every one of them, or any one.
// A tool that the project's track does not use counts as the tool that
// replaces it there, so "D1.8" means T3.D1.8a on a Tier 3 project.
export type Requirement =
  { all: readonly string[] } | { any: readonly string[] }

// Holds when the tool's locked record has one of these values in a select or
// yes/no field. A draft never counts.
export type Condition = {
  tool: string
  field: string
  oneOf: readonly (string | boolean)[]
  // What a closed tool says while the tool is locked without one of these
  // values, such as "This tool opens after D1.4 is delivered."
  note?: string
}

// One way a tool can open: the tools that must be locked first, and the
// answer one of them must hold.
export type Opening = {
  after?: Requirement
  when?: Condition
}

export type ToolRule = Opening & {
  tool: string
  // A rule with no `after` starts as soon as its workbook opens.
  // `openings` are other ways the tool opens, used instead of `after` and
  // `when`: it opens when any one of them holds, such as D2.10 after D2.9
  // with Terms Agreed, or after D2.7 with the draft accepted as it is.
  openings?: readonly Opening[]
  // Runs once per cycle, in the cycles the map's `cycles` sets, such as
  // WB03's payment milestones or WB06's review rounds.
  repeats?: true
  // Only an app job opens the tool, never a person or another tool locking,
  // once its own rule holds too, such as D3.11 the day after a milestone's
  // invoice falls due unpaid. Says what the job waits for, shown while the
  // tool is closed. Nothing waits for such a tool, so a cycle can finish
  // without one.
  byJob?: string
  // A tool of many records that must have a locked record for every row
  // its `manyRecords.from` lists, besides the rule's own `after`, such as
  // D7.7 once every D7.2 category has a locked D7.6 delivery. A locked
  // `after` alone counts any one record.
  everyRecordOf?: string
  // The folder of the map's `folders` the tool sits in, in the side tree,
  // such as P3a.1 in "P3a". It changes nothing about when the tool opens.
  folder?: string
}

// The ways a rule opens its tool: its openings, or its own `after` and
// `when` as the one way.
export function openingsOf(rule: ToolRule): readonly Opening[] {
  return rule.openings ?? [{ after: rule.after, when: rule.when }]
}

// An answer that ends the route. Locking it sets the project's status, which
// makes the project read only. No record is voided.
export type HardStop = Condition & {
  status: Exclude<ProjectStatus, "active">
}

// The repeating tools of a map run in cycles 1, 2, 3 and so on. `count` is the
// field of a locked record that holds the number of cycles: a number, or a
// table with one row per cycle. A cycle after the first starts only once
// `closedBy` is locked in the cycle before it. `less` is how many of those
// were billed before the cycles start, such as D3.1's advance, billed
// through D2.12, so a schedule of three milestones runs two cycles.
//
// Rounds with no fixed count (`openEnded`), such as WB06's client review,
// run round 1 as soon as their tools open, and each later round only once
// `again` holds in the round before it, such as D6.10 asking for more
// changes. A map with no `again` yet runs round 1 only. `named` names each
// cycle until a pick names it, such as "Round 2".
export type Cycles =
  | {
      count: { tool: string; field: string; less?: number }
      closedBy: string
      named?: string
    }
  | { openEnded: true; again?: Condition; named?: string }

// The route through one workbook. A workbook with no tool rules yet opens all
// its tools at once, so its own slice can add the order later.
export type WorkbookMap = {
  workbook: Workbook
  // When the workbook opens. The first workbook has none. `tracks` lists the
  // only tracks that use it, when not every track does.
  opens?: { after: Requirement; tracks?: readonly ServiceTrack[] }
  tools: readonly ToolRule[]
  stops?: readonly HardStop[]
  cycles?: Cycles
  // Groups of tools shown as a folder inside the workbook's folder in the
  // side tree, such as WB05's "P3a — Establish the transformation process".
  // A folder shows only once one of its tools exists.
  folders?: readonly ToolFolder[]
}

export type ToolFolder = { id: string; label: string }

export function requiredTools(requirement: Requirement): readonly string[] {
  return "all" in requirement ? requirement.all : requirement.any
}
