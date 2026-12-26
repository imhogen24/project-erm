import { and, eq, ne } from "drizzle-orm"
import { z } from "zod"

import { getApp } from "../app/app-definition"
import { writeAudit } from "../audit/audit"
import type { Database, Transaction } from "../db"
import {
  projects,
  toolRecords,
  type JsonObject,
  type ProjectStatus,
  type RecordState,
} from "../db/schema"
import { EngineError } from "../errors/engine-error"
import type { AppServiceTrack, AppWorkbook } from "../register"
import { tools, type ToolRegistry } from "../tools/registry"

import { assertWorkflowMaps } from "./check"
import {
  openingsOf,
  requiredTools,
  type Condition,
  type HardStop,
  type Opening,
  type Requirement,
  type ToolFolder,
  type ToolRule,
  type WorkbookMap,
} from "./map"
import { catalogOf, servesTrack, type Catalog } from "./tracks"

export { WorkflowMapError } from "./check"

export class ToolNotAvailableError extends EngineError {
  constructor(message: string) {
    super("INVALID_STATE", message)
  }
}

// The maps a test loaded in place of the app's own (`loadWorkflow`).
let loaded: readonly WorkbookMap[] | undefined

// The maps in force: the app's own (its definition's `workflowMaps`), or
// those a test loaded.
function active(): readonly WorkbookMap[] {
  return loaded ?? getApp().workflowMaps
}

// Checks the maps against the registry's tools and puts them in force. The
// app's own maps are in force from the start, checked when the app registers
// its tools (the ERM's `registerAllTools`); a test loads its own.
export function loadWorkflow(
  maps: readonly WorkbookMap[],
  registry: ToolRegistry = tools
): void {
  assertWorkflowMaps(maps, registry.listTools())
  loaded = maps
}

// The folders a workbook groups its tools in, in the side tree, and the
// folder of each tool in one, from the maps in force.
export function toolFoldersOf(workbook: string) {
  const map = active().find((each) => each.workbook === workbook)
  const none: readonly ToolFolder[] = []

  return {
    folders: map?.folders ?? none,
    folderOf: new Map(
      (map?.tools ?? []).flatMap((rule) =>
        rule.folder ? [[rule.tool, rule.folder] as const] : []
      )
    ),
  }
}

// Whether the tool runs once per payment milestone in the maps in force.
export function repeatsPerCycle(toolId: string): boolean {
  return active().some((map) =>
    map.tools.some((rule) => rule.tool === toolId && rule.repeats)
  )
}

// Whether the tool holds many records per project side by side, each
// addressed by its cycle, such as D7.3's RFQs (`manyRecords`).
export function hasManyRecords(toolId: string): boolean {
  return tools.getTool(toolId)?.manyRecords !== undefined
}

// Whether a record of the tool is addressed by its cycle, as ?cycle=N: a
// tool run once per cycle, or one of many records.
export function addressedByCycle(toolId: string): boolean {
  return repeatsPerCycle(toolId) || hasManyRecords(toolId)
}

// What each cycle of the tool is called before a pick names it, such as
// "Round" for WB06's review rounds; "Cycle" by default.
export function cycleWordOf(toolId: string): string {
  const map = active().find((each) =>
    each.tools.some((rule) => rule.tool === toolId && rule.repeats)
  )

  return map?.cycles?.named ?? "Cycle"
}

// Whether only an app job opens the tool (its rule's `byJob`), such as
// D3.11.
export function opensByJob(toolId: string): boolean {
  return active().some((map) =>
    map.tools.some((rule) => rule.tool === toolId && rule.byJob)
  )
}

export type OpenTool = { toolId: string; cycle: number }

type LiveRecord = {
  toolId: string
  cycle: number
  state: RecordState
  payload: JsonObject
}

type Project = {
  name: string
  serviceTrack: AppServiceTrack
  status: ProjectStatus
}

// Open with the cycle a new record gets, or closed with what is missing.
type Verdict = { cycle: number; missing: string[] }

function listed(values: Condition["oneOf"]) {
  return values.map((value) => JSON.stringify(value)).join(" or ")
}

function stopMatches(stop: HardStop, payload: JsonObject) {
  return isOneOf(stop.oneOf, payload[stop.field])
}

// A value the record does not hold, or holds as another type, matches none.
function isOneOf(
  values: Condition["oneOf"],
  value: JsonObject[string] | undefined
) {
  return values.some((option) => option === value)
}

// Everything the route depends on, read once per question.
class Route {
  private readonly catalog: Catalog

  constructor(
    private readonly project: Project,
    private readonly records: readonly LiveRecord[],
    private readonly maps: readonly WorkbookMap[],
    // The workbooks the app lets a tool start in now, or undefined for an app
    // that leaves it to the maps.
    private readonly startable: readonly AppWorkbook[] | undefined
  ) {
    this.catalog = catalogOf(tools.listTools())
  }

  private get track() {
    return this.project.serviceTrack
  }

  // A tool of many records, such as D7.3, counts as locked once any of its
  // records is, whatever its cycle.
  private locked(toolId: string, cycle: number) {
    const any = hasManyRecords(toolId)

    return this.records.find(
      (record) =>
        record.toolId === toolId &&
        (any || record.cycle === cycle) &&
        record.state === "locked"
    )
  }

  // The rows of a tool of many records' `manyRecords.from` that have no
  // locked record of it yet, such as the D7.2 categories with no locked
  // D7.6 delivery. Every row while the source is not locked. A tool whose
  // records are raised for a picked day has no rows to wait for, which the
  // map check refuses (workflow/check.ts).
  private rowsWithoutRecord(toolId: string): string[] {
    const many = this.catalog.get(toolId)?.manyRecords
    const from = many?.from

    if (!many || !from) {
      return []
    }

    const rows = z
      .array(z.record(z.string(), z.unknown()))
      .catch([])
      .parse(this.locked(from.tool, 1)?.payload[from.field])
      .map((row) => z.string().trim().catch("").parse(row[from.column]))
      .filter(Boolean)

    const done = new Set(
      this.records
        .filter(
          (record) => record.toolId === toolId && record.state === "locked"
        )
        .map((record) =>
          z.string().trim().catch("").parse(record.payload[many.field])
        )
    )

    return rows.length === 0
      ? [from.tool]
      : [...new Set(rows)].filter((row) => !done.has(row))
  }

  private unmetEvery(rule: ToolRule): string[] {
    if (!rule.everyRecordOf) {
      return []
    }

    const missing = this.rowsWithoutRecord(rule.everyRecordOf)

    return missing.length === 0
      ? []
      : [
          `${rule.everyRecordOf} has no locked record yet for ${missing.join(", ")}`,
        ]
  }

  private started(toolId: string, cycle: number) {
    return this.records.some(
      (record) => record.toolId === toolId && record.cycle === cycle
    )
  }

  private repeats(toolId: string) {
    return this.maps.some((map) =>
      map.tools.some((rule) => rule.tool === toolId && rule.repeats)
    )
  }

  // A repeating tool waits for the other repeating tools of its own cycle.
  // Anything else waits for the live round of rounds with no fixed count,
  // so D6.11 waits for the D6.10 of the round the client did not send back,
  // and for cycle 1 otherwise, so WB04 opens on the first payment.
  private cycleFor(
    waiting: ToolRule | undefined,
    toolId: string,
    cycle: number
  ) {
    if (!this.repeats(toolId)) {
      return 1
    }

    return waiting?.repeats ? cycle : (this.liveRound(toolId) ?? 1)
  }

  // In rounds with no fixed count, the first round whose `again` does not
  // hold: the round still running, or the one that ended the rounds.
  private liveRound(toolId: string): number | undefined {
    const cycles = this.maps.find((map) =>
      map.tools.some((rule) => rule.tool === toolId && rule.repeats)
    )?.cycles

    if (!cycles || !("openEnded" in cycles)) {
      return undefined
    }

    const { again } = cycles
    let round = 1

    while (again) {
      const record = this.locked(again.tool, round)

      if (!record || !isOneOf(again.oneOf, record.payload[again.field])) {
        break
      }

      round += 1
    }

    return round
  }

  private named(toolId: string, cycle: number) {
    return this.repeats(toolId) ? `${toolId} of cycle ${cycle}` : toolId
  }

  // The hard stop whose answer is on a locked record, if any.
  stopped(): { stop: HardStop; value: JsonObject[string] } | undefined {
    for (const map of this.maps) {
      for (const stop of map.stops ?? []) {
        const hit = this.records.find(
          (record) =>
            record.toolId === stop.tool &&
            record.state === "locked" &&
            stopMatches(stop, record.payload)
        )

        if (hit) {
          return { stop, value: hit.payload[stop.field] }
        }
      }
    }

    return undefined
  }

  private unmet(
    requirement: Requirement,
    waiting: ToolRule | undefined,
    cycle: number
  ): string[] {
    const tools = requiredTools(requirement).map((id) => {
      const used = this.catalog.onTrack(id, this.track) ?? id

      return { id: used, cycle: this.cycleFor(waiting, used, cycle) }
    })

    const open = tools.filter((tool) => this.locked(tool.id, tool.cycle))

    if ("all" in requirement) {
      return tools
        .filter((tool) => !open.includes(tool))
        .map((tool) => `${this.named(tool.id, tool.cycle)} is not locked yet`)
    }

    return open.length > 0
      ? []
      : [
          `none of ${tools.map((tool) => this.named(tool.id, tool.cycle)).join(", ")} is locked yet`,
        ]
  }

  private unmetCondition(
    condition: Condition,
    waiting: ToolRule,
    cycle: number
  ): string[] {
    const at = this.cycleFor(waiting, condition.tool, cycle)
    const record = this.locked(condition.tool, at)

    if (isOneOf(condition.oneOf, record?.payload[condition.field])) {
      return []
    }

    // A missing record is already said by an `all` that names it. An `any` can
    // be met by another tool, so the condition must still say it here.
    if (
      !record &&
      waiting.after &&
      "all" in waiting.after &&
      waiting.after.all.includes(condition.tool)
    ) {
      return []
    }

    return [
      `${this.named(condition.tool, at)} is not locked with ${condition.field} ${listed(condition.oneOf)}`,
    ]
  }

  // What one way of opening the tool still needs.
  private unmetOpening(
    rule: ToolRule,
    opening: Opening,
    cycle: number
  ): string[] {
    const waiting = { ...rule, ...opening }

    return [
      ...(opening.after ? this.unmet(opening.after, waiting, cycle) : []),
      ...(opening.when
        ? this.unmetCondition(opening.when, waiting, cycle)
        : []),
    ]
  }

  // Nothing when any way of opening the tool holds; otherwise what each
  // still needs.
  private unmetOpenings(rule: ToolRule, cycle: number): string[] {
    const each = openingsOf(rule).map((opening) =>
      this.unmetOpening(rule, opening, cycle)
    )

    if (each.some((missing) => missing.length === 0)) {
      return []
    }

    return each.length === 1
      ? each[0]!
      : [
          `none of its ways to open holds: ${each.map((missing) => missing.join(" and ")).join("; or ")}`,
        ]
  }

  // Whether a way of opening the tool can still hold: its condition's tool
  // is not already locked with another answer.
  private possible(rule: ToolRule, opening: Opening, cycle: number) {
    const { when } = opening

    if (!when) {
      return true
    }

    const record = this.locked(when.tool, this.cycleFor(rule, when.tool, cycle))

    return !record || isOneOf(when.oneOf, record.payload[when.field])
  }

  // The map check allows only a number field or a table here, so the value is
  // a number, a list of rows, or not filled in.
  private cycleCount(map: WorkbookMap): number {
    const cycles = map.cycles!

    if ("openEnded" in cycles) {
      return 0
    }

    const { count } = cycles
    const value = this.locked(count.tool, 1)?.payload[count.field]

    const total =
      z.number().safeParse(value).data ??
      z.array(z.unknown()).safeParse(value).data?.length ??
      0

    return Math.max(0, total - (count.less ?? 0))
  }

  private unmetCycle(map: WorkbookMap, cycle: number): string[] {
    const cycles = map.cycles!

    if ("openEnded" in cycles) {
      return this.unmetRound(cycles, cycle)
    }

    const { count, closedBy } = cycles
    const missing: string[] = []

    if (!this.locked(count.tool, 1)) {
      missing.push(`${count.tool} is not locked yet`)
    } else if (cycle > this.cycleCount(map)) {
      const total = this.cycleCount(map)

      missing.push(
        `${count.tool} leaves ${total} payment milestone${total === 1 ? "" : "s"} to bill, so there is no cycle ${cycle}`
      )
    }

    if (cycle > 1 && !this.locked(closedBy, cycle - 1)) {
      missing.push(`${closedBy} of cycle ${cycle - 1} is not locked yet`)
    }

    return missing
  }

  // An open-ended run's round 1 always holds; a later round, only once its
  // `again` holds in the round before it.
  private unmetRound(
    cycles: Extract<WorkbookMap["cycles"], { openEnded: true }>,
    cycle: number
  ): string[] {
    const { again } = cycles
    const word = cycles.named ?? "cycle"

    if (cycle === 1) {
      return []
    }

    if (!again) {
      return [`there is only ${word.toLowerCase()} 1 so far`]
    }

    const record = this.locked(again.tool, cycle - 1)

    return isOneOf(again.oneOf, record?.payload[again.field])
      ? []
      : [
          `${this.named(again.tool, cycle - 1)} is not locked with ${again.field} ${listed(again.oneOf)}`,
        ]
  }

  // Whether `toolId` can start in `cycle`, or the first cycle it has no
  // record in when no cycle is given. `again` asks whether its rule holds
  // for a record it already has, as for a review reopened to run again.
  verdict(
    toolId: string,
    cycle?: number,
    again = false,
    byJob = false
  ): Verdict {
    const tool = this.catalog.get(toolId)!
    const map = this.maps.find((entry) => entry.workbook === tool.workbook)
    const rule = map?.tools.find((entry) => entry.tool === toolId)
    const repeating = rule?.repeats === true
    // A tool of many records, such as D7.3, starts a record in any cycle
    // its rule holds for; nothing ties one cycle to the one before.
    const many = tool.manyRecords !== undefined

    let at = cycle ?? 1

    if (cycle === undefined && (repeating || many)) {
      while (this.started(toolId, at)) {
        at++
      }
    }

    const missing: string[] = []

    if (this.project.status !== "active") {
      missing.push(`the project is ${this.project.status}`)
    }

    const stopped = this.stopped()

    if (stopped) {
      missing.push(
        `the route ended when ${stopped.stop.tool} was locked with ${stopped.stop.field} ${JSON.stringify(stopped.value)}`
      )
    }

    if (!map) {
      missing.push(`${tool.workbook} has no workflow map yet`)

      return { cycle: at, missing }
    }

    if (!servesTrack(tool, this.track)) {
      missing.push(`${this.track} projects do not use ${toolId}`)
    }

    if (map.opens?.tracks && !map.opens.tracks.includes(this.track)) {
      missing.push(`${this.track} projects skip ${map.workbook}`)
    } else if (map.opens) {
      missing.push(...this.unmet(map.opens.after, undefined, at))
    }

    if (this.startable && !this.startable.includes(map.workbook)) {
      missing.push(`${map.workbook} is not open on this project`)
    }

    if (map.tools.length > 0 && !rule) {
      missing.push(`${toolId} has no rule in the ${map.workbook} map`)
    }

    if (!repeating && !many && at !== 1) {
      missing.push(`${toolId} does not repeat, so it only has cycle 1`)
    }

    // In development, a Dev: Every Tool Unlocked project opens every tool of
    // the workbook at once (dev-unlocked.ts).
    const waits = !(
      (getApp().opensEveryTool?.(this.project.name) ?? false) &&
      !map.opens
    )

    if (waits && rule) {
      missing.push(...this.unmetOpenings(rule, at), ...this.unmetEvery(rule))
    }

    if (rule?.byJob && !byJob) {
      missing.push(`${toolId} is opened by the app ${rule.byJob}`)
    }

    if (repeating) {
      missing.push(...this.unmetCycle(map, at))
    }

    if (!again && this.started(toolId, at)) {
      missing.push(
        repeating || many
          ? `${toolId} already has a record in cycle ${at}`
          : `${toolId} already has a record`
      )
    }

    return { cycle: at, missing }
  }

  // What the tool's condition says while it holds the tool closed: its tool is
  // locked, but without one of the values. Null otherwise.
  noteFor(toolId: string, cycle: number): string | null {
    const tool = this.catalog.get(toolId)!
    const map = this.maps.find((entry) => entry.workbook === tool.workbook)
    const rule = map?.tools.find((entry) => entry.tool === toolId)

    if (rule?.byJob) {
      return `The app opens this tool ${rule.byJob}.`
    }

    const condition = rule?.openings ? undefined : rule?.when

    if (!condition?.note) {
      return null
    }

    const record = this.locked(
      condition.tool,
      this.cycleFor(rule, condition.tool, cycle)
    )

    return record && !isOneOf(condition.oneOf, record.payload[condition.field])
      ? condition.note
      : null
  }

  // The earlier tools that still have to be locked before this one can start,
  // for a screen that says what a tool is waiting for. An `any` requirement
  // that one locked tool already meets waits on nothing.
  waitingOn(toolId: string, cycle: number): string[] {
    const tool = this.catalog.get(toolId)!
    const map = this.maps.find((entry) => entry.workbook === tool.workbook)
    const rule = map?.tools.find((entry) => entry.tool === toolId)

    const waiting = (requirement: Requirement, by?: ToolRule) => {
      const ids = requiredTools(requirement).map(
        (id) => this.catalog.onTrack(id, this.track) ?? id
      )

      const open = ids.filter((id) =>
        this.locked(id, this.cycleFor(by, id, cycle))
      )

      if ("any" in requirement && open.length > 0) {
        return []
      }

      return ids.filter((id) => !open.includes(id))
    }

    // Only the ways of opening that can still hold: on a project where the
    // client asked to negotiate, D2.10 waits for D2.9, not for D2.7.
    // Once one way holds, the rule waits for nothing.
    const openings =
      !rule ||
      openingsOf(rule).some(
        (opening) => this.unmetOpening(rule, opening, cycle).length === 0
      )
        ? []
        : openingsOf(rule).filter((opening) =>
            this.possible(rule, opening, cycle)
          )

    const every =
      rule?.everyRecordOf && this.unmetEvery(rule).length > 0
        ? [rule.everyRecordOf]
        : []

    return [
      ...new Set([
        ...(map?.opens ? waiting(map.opens.after) : []),
        ...openings.flatMap((opening) =>
          opening.after ? waiting(opening.after, rule) : []
        ),
        ...every,
      ]),
    ]
  }

  openTools(): OpenTool[] {
    const open: OpenTool[] = []

    for (const map of this.maps) {
      for (const tool of this.catalog.inWorkbook(map.workbook)) {
        const { cycle, missing } = this.verdict(tool.id)

        if (missing.length === 0) {
          open.push({ toolId: tool.id, cycle })
        }
      }
    }

    return open
  }
}

// `hold` keeps the workbooks the app opened as they are until the transaction
// ends, for one that starts a record.
async function routeOf(
  transaction: Transaction,
  projectId: string,
  { hold = false }: { hold?: boolean } = {}
): Promise<Route> {
  const [project] = await transaction
    .select({
      name: projects.name,
      serviceTrack: projects.serviceTrack,
      status: projects.status,
    })
    .from(projects)
    .where(eq(projects.id, projectId))

  if (!project) {
    throw new EngineError("NOT_FOUND", `No project with id ${projectId}`)
  }

  const records = await transaction
    .select({
      toolId: toolRecords.toolId,
      cycle: toolRecords.cycle,
      state: toolRecords.state,
      payload: toolRecords.payload,
    })
    .from(toolRecords)
    .where(
      and(eq(toolRecords.projectId, projectId), ne(toolRecords.state, "void"))
    )

  const startable = await getApp().startableWorkbooks?.(
    transaction,
    projectId,
    { hold }
  )

  return new Route(project, records, active(), startable)
}

// Whether a tool with no record yet can be started, for a screen that says why
// not. `waitingOn` names the earlier tools still to be locked, and `note` is
// what an unmet condition says, such as a delivery D1.5 waits for.
export type ToolStatus = {
  cycle: number
  missing: string[]
  waitingOn: string[]
  note: string | null
}

export async function toolStatus(
  database: Database,
  projectId: string,
  toolId: string
): Promise<ToolStatus> {
  return database.transaction(async (transaction) => {
    const route = await routeOf(transaction, projectId)
    const { cycle, missing } = route.verdict(toolId)

    return {
      cycle,
      missing,
      waitingOn: missing.length === 0 ? [] : route.waitingOn(toolId, cycle),
      note: missing.length === 0 ? null : route.noteFor(toolId, cycle),
    }
  })
}

// For each tool, whether it can be started now: null when it can, or the
// tools it is waiting on (empty when it is held up for another reason, such
// as the project being on hold). One route serves every tool, so a whole
// overview costs one read.
export async function toolGates(
  database: Database,
  projectId: string,
  toolIds: readonly string[]
): Promise<Map<string, string[] | null>> {
  return database.transaction(async (transaction) => {
    const route = await routeOf(transaction, projectId)

    return new Map(
      toolIds.map((toolId) => {
        // A tool the registry does not hold has no place on the route; the
        // record screen refuses it on its own.
        if (!tools.getTool(toolId)) {
          return [toolId, null]
        }

        const { cycle, missing } = route.verdict(toolId)

        return [
          toolId,
          missing.length === 0 ? null : route.waitingOn(toolId, cycle),
        ]
      })
    )
  })
}

// What each closed tool's condition says, for the tools that have one to say.
export async function toolNotes(
  database: Database,
  projectId: string,
  toolIds: readonly string[]
): Promise<Map<string, string>> {
  return database.transaction(async (transaction) => {
    const route = await routeOf(transaction, projectId)
    const notes = new Map<string, string>()

    for (const toolId of toolIds) {
      if (!tools.getTool(toolId)) {
        continue
      }

      const { cycle, missing } = route.verdict(toolId)
      const note = missing.length === 0 ? null : route.noteFor(toolId, cycle)

      if (note) {
        notes.set(toolId, note)
      }
    }

    return notes
  })
}

// The tools that can be started on the project now, each with the cycle its
// new record gets. Only locked records count.
export async function availableTools(
  database: Database,
  projectId: string
): Promise<OpenTool[]> {
  return database.transaction((transaction) =>
    openToolsIn(transaction, projectId)
  )
}

// The same, read inside the caller's transaction, so a record it has just
// locked counts.
export async function openToolsIn(
  transaction: Transaction,
  projectId: string
): Promise<OpenTool[]> {
  return (await routeOf(transaction, projectId)).openTools()
}

// Whether the rule that opens a tool holds again on the project now, read
// inside the caller's transaction, for a tool that already has a record,
// such as a review that runs again once the work it sent back is revised;
// for a tool run once per payment milestone, in that milestone's `cycle`.
export async function opensAgainIn(
  transaction: Transaction,
  projectId: string,
  toolId: string,
  cycle = 1
): Promise<boolean> {
  const route = await routeOf(transaction, projectId)

  return route.verdict(toolId, cycle, true).missing.length === 0
}

// Every tool a tool's rule waits for, and those they wait for in turn, as the
// project's track names them, such as D2.3 and D2.2 for D2.4. A tool's
// condition counts as waiting for its tool.
export function waitsOn(toolId: string, track: AppServiceTrack): Set<string> {
  const catalog = catalogOf(tools.listTools())
  const rules = active().flatMap((map) => map.tools)
  const found = new Set<string>()
  const queue = [toolId]

  while (queue.length > 0) {
    const id = queue.pop()!
    const rule = rules.find((entry) => entry.tool === id)

    const named = (rule ? openingsOf(rule) : []).flatMap((opening) => [
      ...(opening.after ? requiredTools(opening.after) : []),
      ...(opening.when ? [opening.when.tool] : []),
    ])

    for (const name of named) {
      const used = catalog.onTrack(name, track) ?? name

      if (!found.has(used)) {
        found.add(used)
        queue.push(used)
      }
    }
  }

  return found
}

// Runs inside the transaction that creates the record, and returns the cycle
// the record gets. `byJob` is the app job that opens a tool only it opens
// (the rule's `byJob`).
export async function assertAvailable(
  transaction: Transaction,
  projectId: string,
  toolId: string,
  cycle?: number,
  byJob = false
): Promise<number> {
  const route = await routeOf(transaction, projectId, { hold: true })
  const verdict = route.verdict(toolId, cycle, false, byJob)

  if (verdict.missing.length > 0) {
    throw new ToolNotAvailableError(
      `${toolId} cannot be started: ${verdict.missing.join("; ")}`
    )
  }

  return verdict.cycle
}

// Runs inside the transaction that locks the record. When the locked answer is
// a hard stop, the project takes the stop's status and becomes read only.
export async function applyHardStop(
  transaction: Transaction,
  actor: string,
  record: { projectId: string; toolId: string; payload: JsonObject }
): Promise<void> {
  const stop = active()
    .flatMap((map) => map.stops ?? [])
    .find(
      (entry) =>
        entry.tool === record.toolId && stopMatches(entry, record.payload)
    )

  if (!stop) {
    return
  }

  // The same lock the update takes, so records being created at this moment,
  // which hold a key share lock, are not waited on.
  const [current] = await transaction
    .select({ status: projects.status })
    .from(projects)
    .where(eq(projects.id, record.projectId))
    .for("no key update")

  await transaction
    .update(projects)
    .set({ status: stop.status })
    .where(eq(projects.id, record.projectId))

  await writeAudit(
    transaction,
    {
      recordId: null,
      projectId: record.projectId,
      actor,
      action: "transitioned",
      reason: `${stop.tool} was locked with ${stop.field} ${JSON.stringify(record.payload[stop.field])}`,
    },
    [{ field: "status", oldValue: current!.status, newValue: stop.status }]
  )
}
