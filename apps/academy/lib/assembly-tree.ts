import type { JsonObject } from "@imhogen/engine/db/schema"
import { describedOption, picksOf } from "@imhogen/engine/fields/multi-pick"
import type { FieldError } from "@imhogen/engine/records/validate"
import type { TableField } from "@imhogen/engine/tools/define-tool"
import { z } from "zod"

import { ABOVE_ZERO } from "@/lib/calculations"
import { WHOLE_NUMBER } from "@/lib/definitive-spec"
import { finishedRows } from "@/lib/finished-rows"
import { tableOf, type GateWork } from "@/lib/gate"
import type { Around } from "@/lib/live-values"
import { isRowStarted } from "@/lib/started-rows"
import { ASSY_TREE, MASTER_BOM } from "@/lib/tool-id"
import { MAX_LEVEL, NOTHING, TOP_PARENT, YES } from "@/workbooks/02E/lists"
import { nodesTable, partsTable } from "@/workbooks/02E/tables"

// The levels, outline, totals and rules of Assy Tree (L0-L4) (02E-P6.2), on the
// page as it is typed, on the server, in G-5.5, and for later phases. Everything
// here is a pure function of saved answers.

export const SECOND_ROOT = "Only one node is the whole machine."

export const NEED_ROOT = 'Pick "-" for the node that is the whole machine.'

export const IN_CYCLE = "This node is under itself."

export const TOO_DEEP = "The tree goes down to L4 at most."

export const NEED_PART_OR_CHILD = "Pick a part, or put a node under this one."

const numberIn = z.number().optional().catch(undefined)

const text = z.string().catch("")

const textIn = (row: JsonObject | undefined, key: string) =>
  text.parse(row?.[key]).trim()

const validWholeAbove0 = (value: JsonObject[string] | undefined) => {
  const num = numberIn.parse(value)

  return num !== undefined && num > 0 && Number.isInteger(num) ? num : undefined
}

export type BomPartRef = {
  id: string
  name: string
}

export type TreeNodeState = {
  id: string
  parent: string
  depth?: number
  level: string
  partNumber: string
  description: string
  parts: string[]
  quantity?: number
  hasChild: boolean
  isRoot: boolean
  isExtraRoot: boolean
  inCycle: boolean
  tooDeep: boolean
  needsPart: boolean
  isComplete: boolean
  isSynced: boolean
  isLocked: boolean
  isReady: boolean
  // Whether somebody wrote in the row. An untouched one is in no total.
  isStarted: boolean
}

export type AssemblyTree = {
  nodes: TreeNodeState[]
  bomParts: BomPartRef[]
  coveredParts: string[]
  missingParts: string[]
  hasRoot: boolean
  outline: string
}

// The parts of Master BOM that can be picked in the tree: those with an ID and name.
export function bomPartsOf(payload: JsonObject | undefined): BomPartRef[] {
  return tableOf(payload, partsTable.key).flatMap((row) => {
    const id = textIn(row, "id")
    const name = textIn(row, "name")

    return id !== "" && name !== "" ? [{ id, name }] : []
  })
}

const nodesWithBomParts = (bomParts: readonly BomPartRef[]): TableField => {
  const options = bomParts.map(({ id, name }) => describedOption(id, name))

  return {
    ...nodesTable,
    columns: nodesTable.columns.map((column) =>
      column.type === "select" && column.key === "parts"
        ? { ...column, options }
        : column
    ),
  }
}

function duplicatePartNumbers(rows: readonly JsonObject[]): Set<string> {
  const counts = new Map<string, number>()

  for (const row of rows) {
    const value = textIn(row, "partNumber").toLowerCase()

    if (value !== "") {
      counts.set(value, (counts.get(value) ?? 0) + 1)
    }
  }

  return new Set(
    [...counts.entries()].flatMap(([value, count]) =>
      count > 1 ? [value] : []
    )
  )
}

type DepthCheck = {
  depth?: number
  inCycle: boolean
  tooDeep: boolean
}

const CYCLE = "in cycle"

// How deep each node is by its ID: 0 for one under the top. Undefined for one whose
// parents never reach the top. Each parent is followed once, however long the chain is.
function levelsOf(
  parentOf: ReadonlyMap<string, string>
): ReadonlyMap<string, number | typeof CYCLE | undefined> {
  const levels = new Map<string, number | typeof CYCLE | undefined>()

  for (const start of parentOf.keys()) {
    const path: string[] = []
    const placeOf = new Map<string, number>()
    let id = start

    while (parentOf.has(id) && !levels.has(id) && !placeOf.has(id)) {
      placeOf.set(id, path.length)
      path.push(id)
      id = parentOf.get(id)!
    }

    const cycleFrom = placeOf.get(id) ?? path.length
    const end = levels.get(id)
    let above = id === TOP_PARENT ? -1 : end === CYCLE ? undefined : end

    for (const [place, each] of [...path.entries()].toReversed()) {
      if (place >= cycleFrom) {
        levels.set(each, CYCLE)
      } else {
        above = above === undefined ? undefined : above + 1
        levels.set(each, above)
      }
    }
  }

  return levels
}

function depthOf(
  id: string,
  parent: string,
  levels: ReturnType<typeof levelsOf>
): DepthCheck {
  const above = parent === TOP_PARENT ? -1 : levels.get(parent)

  if (above === CYCLE) {
    return { inCycle: levels.get(id) === CYCLE, tooDeep: false }
  }

  if (above === undefined) {
    return { inCycle: false, tooDeep: false }
  }

  return above >= MAX_LEVEL
    ? { inCycle: false, tooDeep: true }
    : { depth: above + 1, inCycle: false, tooDeep: false }
}

// Depth-first outline of every node that has a level (L0 to L4), siblings in table
// order, one en-dash per level below L0.
export function outlineOf(nodes: readonly TreeNodeState[]): string {
  const byParent = new Map<string, TreeNodeState[]>()
  const roots: TreeNodeState[] = []

  for (const node of nodes) {
    if (node.depth === undefined) {
      continue
    }

    if (node.depth === 0) {
      roots.push(node)
    } else {
      const list = byParent.get(node.parent) ?? []

      list.push(node)
      byParent.set(node.parent, list)
    }
  }

  const lines: string[] = []
  const seen = new Set<string>()

  function visit(node: TreeNodeState) {
    const depth = node.depth!

    const dashes =
      depth === 0
        ? ""
        : `${Array.from({ length: depth }, () => "–").join(" ")} `

    const label = [node.partNumber, node.description].filter(Boolean).join(" ")

    lines.push(`${dashes}L${depth}${label ? ` ${label}` : ""}`)

    if (node.id === "" || seen.has(node.id)) {
      return
    }

    seen.add(node.id)

    for (const child of byParent.get(node.id) ?? []) {
      if (child.depth === depth + 1) {
        visit(child)
      }
    }
  }

  for (const root of roots) {
    visit(root)
  }

  return lines.join("\n")
}

// Pure analysis of the assembly tree from the saved records of 02E-P6.1 and 02E-P6.2.
export function treeNodesOf(
  records: Pick<GateWork, "records">["records"]
): AssemblyTree {
  const payload = records[ASSY_TREE]
  const bomParts = bomPartsOf(records[MASTER_BOM])
  const bomPartIds = new Set(bomParts.map(({ id }) => id))
  const rows = tableOf(payload, nodesTable.key)
  const finished = finishedRows(nodesWithBomParts(bomParts), payload)
  const duplicates = duplicatePartNumbers(rows)

  const byId = new Map<string, string>()

  for (const row of rows) {
    const id = textIn(row, "id")

    if (id !== "") {
      byId.set(id, textIn(row, "parent"))
    }
  }

  const levels = levelsOf(byId)

  const rootIndices = rows.flatMap((row, index) =>
    textIn(row, "parent") === TOP_PARENT ? [index] : []
  )

  const hasRoot = rootIndices.length > 0

  const childrenOf = new Set(
    rows.flatMap((row) => {
      const parent = textIn(row, "parent")

      return parent !== "" && parent !== TOP_PARENT ? [parent] : []
    })
  )

  const nodes: TreeNodeState[] = rows.map((row, index) => {
    const id = textIn(row, "id")
    const parent = textIn(row, "parent")
    const partNumber = textIn(row, "partNumber")
    const description = textIn(row, "description")
    const parts = picksOf(textIn(row, "parts"))
    const quantity = validWholeAbove0(row.quantity)
    const hasChild = id !== "" && childrenOf.has(id)
    const isRoot = parent === TOP_PARENT
    const isExtraRoot = isRoot && index !== rootIndices[0]
    const { depth, inCycle, tooDeep } = depthOf(id, parent, levels)
    const level = depth === undefined ? NOTHING : `L${depth}`
    const needsPart = !hasChild && parts.length === 0
    const partsValid = parts.every((partId) => bomPartIds.has(partId))

    const isComplete =
      finished[index]! &&
      quantity !== undefined &&
      depth !== undefined &&
      hasRoot &&
      !isExtraRoot &&
      !inCycle &&
      !tooDeep &&
      !needsPart &&
      partsValid &&
      !duplicates.has(partNumber.toLowerCase())

    const isSynced = row.synced === YES
    const isLocked = row.locked === YES

    return {
      id,
      parent,
      depth,
      level,
      partNumber,
      description,
      parts,
      quantity,
      hasChild,
      isRoot,
      isExtraRoot,
      inCycle,
      tooDeep,
      needsPart,
      isComplete,
      isSynced,
      isLocked,
      isReady: isComplete && isSynced && isLocked,
      isStarted: isRowStarted(nodesTable, row),
    }
  })

  const pickedInTree = new Set(nodes.flatMap(({ parts }) => parts))

  const coveredParts = bomParts.flatMap(({ id }) =>
    pickedInTree.has(id) ? [id] : []
  )

  const missingParts = bomParts.flatMap(({ id }) =>
    pickedInTree.has(id) ? [] : [id]
  )

  return {
    nodes,
    bomParts,
    coveredParts,
    missingParts,
    hasRoot,
    outline: outlineOf(nodes),
  }
}

export function assyTreeValues(
  payload: JsonObject,
  around: Pick<Around, "records">
): JsonObject {
  const tree = treeNodesOf({ ...around.records, [ASSY_TREE]: payload })

  const count = tree.nodes.filter(({ isStarted }) => isStarted).length

  const matching = tree.nodes.filter(
    ({ isComplete, isSynced }) => isComplete && isSynced
  ).length

  const locked = tree.nodes.filter(
    ({ isComplete, isLocked }) => isComplete && isLocked
  ).length

  return {
    nodes: tree.nodes.map(({ level }) => ({ level })),
    nodeCount: String(count),
    matchingCount: `${matching} of ${count}`,
    lockedCount: `${locked} of ${count}`,
    partsInTree: `${tree.coveredParts.length} of ${tree.bomParts.length}`,
    outline: tree.outline,
  }
}

// What is wrong beyond the cells' own rules: missing or second top node, cycles,
// nodes deeper than L4, leaf nodes without a part, and non-whole or non-positive
// Qty. Duplicates, removed picks and fewer than 15 rows are reported by the
// engine's tableProblems.
export function assyTreeProblems(
  payload: JsonObject,
  around?: Pick<Around, "records">
): FieldError[] {
  const rows = tableOf(payload, nodesTable.key)
  const tree = treeNodesOf({ ...around?.records, [ASSY_TREE]: payload })
  const errors: FieldError[] = []

  tree.nodes.forEach((node, index) => {
    const parentMessage =
      // Said before a circle: with no top node, that is what to correct first.
      index === 0 && !tree.hasRoot
        ? NEED_ROOT
        : node.isExtraRoot
          ? SECOND_ROOT
          : node.inCycle
            ? IN_CYCLE
            : node.tooDeep
              ? TOO_DEEP
              : undefined

    if (parentMessage) {
      errors.push({
        field: nodesTable.key,
        row: index,
        column: "parent",
        message: parentMessage,
      })
    }

    if (node.needsPart) {
      errors.push({
        field: nodesTable.key,
        row: index,
        column: "parts",
        message: NEED_PART_OR_CHILD,
      })
    }

    const qty = numberIn.parse(rows[index]?.quantity)

    if (qty !== undefined) {
      if (qty <= 0) {
        errors.push({
          field: nodesTable.key,
          row: index,
          column: "quantity",
          message: ABOVE_ZERO,
        })
      } else if (!Number.isInteger(qty)) {
        errors.push({
          field: nodesTable.key,
          row: index,
          column: "quantity",
          message: WHOLE_NUMBER,
        })
      }
    }
  })

  return errors
}
