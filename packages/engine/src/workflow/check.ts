import { getApp } from "../app/app-definition"
import { EngineError } from "../errors/engine-error"
import type { AppServiceTrack } from "../register"
import type { ToolDefinition } from "../tools/define-tool"

import {
  openingsOf,
  requiredTools,
  type Condition,
  type Requirement,
  type WorkbookMap,
} from "./map"
import { catalogOf, servesTrack, tracksOf, type Catalog } from "./tracks"

export class WorkflowMapError extends EngineError {
  constructor(message: string) {
    super("INVALID_STATE", message)
  }
}

function checkRequirement(
  catalog: Catalog,
  who: string,
  requirement: Requirement,
  tracks: readonly AppServiceTrack[],
  broken: string[]
) {
  const names = requiredTools(requirement)

  if (names.length === 0) {
    broken.push(`${who} waits for an empty list of tools`)
  }

  for (const name of names) {
    if (name === who) {
      broken.push(`${who} waits for itself`)
    } else if (!catalog.get(name)) {
      broken.push(`${who} waits for ${name}, which does not exist`)
    } else if (catalog.get(name)?.living) {
      broken.push(`${who} waits for ${name}, a living record that never locks`)
    } else if (!("any" in requirement)) {
      for (const track of tracks) {
        if (!catalog.onTrack(name, track)) {
          broken.push(
            `${who} waits for ${name}, which ${track} projects do not use`
          )
        }
      }
    }
  }

  // Any one of the tools will do, so each track needs one it uses, such as
  // Workbook 7 after D6.11 on Tier 1 and after T3.D4.8a on Tier 3.
  if ("any" in requirement && names.every((name) => catalog.get(name))) {
    for (const track of tracks) {
      if (!names.some((name) => catalog.onTrack(name, track))) {
        broken.push(
          `${who} waits for any of ${names.join(", ")}, none of which ${track} projects use`
        )
      }
    }
  }
}

// Only a select or a yes/no field can decide the route, so every value the
// condition names must be one the field can hold.
function checkCondition(
  catalog: Catalog,
  who: string,
  condition: Condition,
  tracks: readonly AppServiceTrack[],
  broken: string[]
) {
  const tool = catalog.get(condition.tool)
  const field = tool?.fields.find((entry) => entry.key === condition.field)
  const at = `${condition.tool}.${condition.field}`

  if (!tool) {
    broken.push(`${who} reads ${condition.tool}, which does not exist`)

    return
  }

  if (!field) {
    broken.push(`${who} reads ${at}, which ${tool.id} does not have`)

    return
  }

  if (tool.living) {
    broken.push(`${who} reads ${tool.id}, a living record that never locks`)
  }

  for (const track of tracks) {
    if (!servesTrack(tool, track)) {
      broken.push(`${who} reads ${tool.id}, which ${track} projects do not use`)
    }
  }

  if (condition.oneOf.length === 0) {
    broken.push(`${who} expects ${at} to be one of an empty list`)
  }

  for (const value of condition.oneOf) {
    if (field.type === "select") {
      if (!field.options.some((option) => option === value)) {
        broken.push(
          `${who} expects ${at} to be ${JSON.stringify(value)}, which is not one of its options`
        )
      }
    } else if (field.type === "boolean") {
      if (value !== true && value !== false) {
        broken.push(
          `${who} expects ${at} to be ${JSON.stringify(value)}, but it is a yes/no field`
        )
      }
    } else {
      broken.push(
        `${who} reads ${at}, a ${field.type} field, but only a select or yes/no field can decide the route`
      )

      return
    }
  }
}

function checkMap(
  catalog: Catalog,
  map: WorkbookMap,
  own: ToolDefinition[],
  broken: string[]
) {
  const ruled = new Set<string>()

  for (const rule of map.tools) {
    const tool = catalog.get(rule.tool)

    if (!tool) {
      broken.push(
        `${map.workbook} has a rule for ${rule.tool}, which does not exist`
      )

      continue
    }

    if (tool.workbook !== map.workbook) {
      broken.push(`${rule.tool} is in ${tool.workbook}, not ${map.workbook}`)
    }

    if (ruled.has(rule.tool)) {
      broken.push(`${rule.tool} has two rules`)
    }

    ruled.add(rule.tool)

    if (
      rule.folder !== undefined &&
      !map.folders?.some((folder) => folder.id === rule.folder)
    ) {
      broken.push(
        `${rule.tool} sits in folder ${rule.folder}, which ${map.workbook} does not have`
      )
    }

    if (
      rule.everyRecordOf !== undefined &&
      !catalog.get(rule.everyRecordOf)?.manyRecords
    ) {
      broken.push(
        `${rule.tool} waits for every record of ${rule.everyRecordOf}, which does not hold many records`
      )
    }

    if (
      rule.everyRecordOf !== undefined &&
      catalog.get(rule.everyRecordOf)?.manyRecords?.picked
    ) {
      broken.push(
        `${rule.tool} waits for every record of ${rule.everyRecordOf}, whose records are raised for picked days, not rows`
      )
    }

    if (rule.repeats && !map.cycles) {
      broken.push(
        `${rule.tool} repeats, but ${map.workbook} does not say how many cycles there are`
      )
    }

    const tracks = tracksOf(tool)

    if (rule.openings && (rule.after || rule.when)) {
      broken.push(
        `${rule.tool} has openings, so its own after and when are never read`
      )
    }

    if (rule.openings && rule.openings.length < 2) {
      broken.push(`${rule.tool} has openings, but fewer than two`)
    }

    for (const opening of openingsOf(rule)) {
      if (opening.after) {
        checkRequirement(catalog, rule.tool, opening.after, tracks, broken)
      }

      if (opening.when) {
        checkCondition(catalog, rule.tool, opening.when, tracks, broken)
      }
    }
  }

  // A workbook with no rules opens all its tools at once, on purpose.
  if (map.tools.length > 0) {
    for (const tool of own) {
      if (!ruled.has(tool.id)) {
        broken.push(`${tool.id} is in ${map.workbook}, but has no rule there`)
      }
    }
  }

  if (map.opens) {
    checkRequirement(
      catalog,
      map.workbook,
      map.opens.after,
      map.opens.tracks ?? getApp().tracks,
      broken
    )
  }

  for (const stop of map.stops ?? []) {
    const tool = catalog.get(stop.tool)

    checkCondition(
      catalog,
      `The hard stop on ${stop.tool}`,
      stop,
      tool ? tracksOf(tool) : [],
      broken
    )
  }

  if (map.cycles && "openEnded" in map.cycles) {
    const { again } = map.cycles

    if (
      again &&
      !map.tools.some((rule) => rule.tool === again.tool && rule.repeats)
    ) {
      broken.push(
        `${map.workbook} starts another round from ${again.tool}, which is not one of its repeating tools`
      )
    }

    if (again) {
      const tool = catalog.get(again.tool)

      checkCondition(
        catalog,
        `The next round's ${again.tool}`,
        again,
        tool ? tracksOf(tool) : [],
        broken
      )
    }
  } else if (map.cycles) {
    const { count, closedBy } = map.cycles
    const counter = catalog.get(count.tool)
    const field = counter?.fields.find((entry) => entry.key === count.field)

    if (!counter) {
      broken.push(
        `${map.workbook} counts cycles in ${count.tool}, which does not exist`
      )
    } else if (!field) {
      broken.push(
        `${map.workbook} counts cycles in ${count.tool}.${count.field}, which ${count.tool} does not have`
      )
    } else if (field.type !== "number" && field.type !== "table") {
      broken.push(
        `${map.workbook} counts cycles in ${count.tool}.${count.field}, a ${field.type} field, but only a number or a table can count them`
      )
    }

    if (map.tools.some((rule) => rule.tool === count.tool && rule.repeats)) {
      broken.push(
        `${map.workbook} counts cycles in ${count.tool}, which itself repeats`
      )
    }

    if (!map.tools.some((rule) => rule.tool === closedBy && rule.repeats)) {
      broken.push(
        `${map.workbook} closes a cycle with ${closedBy}, which is not one of its repeating tools`
      )
    }
  }
}

// Describes every rule that names a tool, field or option that does not
// exist, and every tool a review sends back that does not. A map is checked
// once its workbook has a tool, since until then nothing in it can start.
export function brokenWorkflowRules(
  maps: readonly WorkbookMap[],
  tools: readonly ToolDefinition[]
): string[] {
  const catalog = catalogOf(tools)
  const broken: string[] = []
  const seen = new Set<string>()

  for (const map of maps) {
    if (seen.has(map.workbook)) {
      broken.push(`${map.workbook} has two maps`)
    }

    seen.add(map.workbook)

    const own = catalog.inWorkbook(map.workbook)

    if (own.length > 0) {
      checkMap(catalog, map, own, broken)
    }
  }

  for (const tool of tools) {
    for (const id of tool.sendsBackTo?.tools ?? []) {
      if (!catalog.get(id)) {
        broken.push(`${tool.id} sends back ${id}, which does not exist`)

        continue
      }

      for (const track of tracksOf(tool)) {
        if (!catalog.onTrack(id, track)) {
          broken.push(
            `${tool.id} sends back ${id}, which ${track} projects do not use`
          )
        }
      }
    }
  }

  return broken
}

export function assertWorkflowMaps(
  maps: readonly WorkbookMap[],
  tools: readonly ToolDefinition[]
): void {
  const broken = brokenWorkflowRules(maps, tools)

  if (broken.length > 0) {
    throw new WorkflowMapError(
      `The workflow map is broken: ${broken.join("; ")}`
    )
  }
}
