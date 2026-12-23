import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import type { Transaction } from "@imhogen/engine/audit"
import {
  EVOKED_FUNCTIONS,
  evokedFunctionRows,
} from "@/server/design/evoked-functions"
import {
  EVOKED_MORPHOLOGICAL_MATRIX,
  evokedMatrixRows,
} from "@/server/design/evoked-morphological-matrix"
import {
  MORPHOLOGICAL_MATRIX,
  matrixRows,
} from "@/server/design/morphological-matrix"
import {
  CONCEPT_SYNTHESIS,
  EVOKED_CONCEPT_SYNTHESIS,
  conceptSynthesisRows,
  evokedConceptSynthesisRows,
  lockedConceptCount,
} from "@/server/design/concept-synthesis"
import {
  FINAL_ORGAN_STRUCTURE,
  finalOrganStructureRows,
} from "@/server/design/final-organ-structure"
import {
  DRAFTING_EXECUTION,
  draftingRows,
} from "@/server/drafting/drafting-execution"
import {
  DELIVERY_TRANSMITTAL,
  deliveryTransmittalRows,
} from "@/lib/delivery-transmittal"
import {
  ASSET_MANIFEST,
  assetManifestRows,
} from "@/server/rendering/asset-manifest"
import type { Field, ToolDefinition } from "@imhogen/engine/tools/define-tool"
import {
  unmetScoreGridSources,
  withScoreGridCounts,
} from "@/server/records/score-grid-sources"
import { tools } from "@imhogen/engine/tools/registry"
import {
  conceptGridOf,
  conceptNameAt,
} from "@imhogen/engine/fields/concept-grid"

import type { FieldError } from "@imhogen/engine/records/validate"

type Reader = Pick<Transaction, "select">

type TableField = Extract<Field, { type: "table" }>

type ConceptGridField = Extract<Field, { type: "conceptGrid" }>

const rows = z.array(z.record(z.string(), z.unknown()).catch({})).catch([])

const text = z.string().trim().catch("")

// The rows each table of the tool that keeps the rows it starts on
// (`keptRows`) starts on, built from the project's other tools, by table:
// P3b.2's evoked functions from P3b.1, P4.1a's matrix from P3b.1, and
// P4.1b's matrix from P3b.2, P4.5b's blocks from P4.3's syntheses,
// D6.5.3's components from D6.5.2's items, D6.1's files from the sheet's
// three, and RND.D1.3's assets from RND.D1.1's components.
export async function keptRowsOf(
  database: Reader,
  projectId: string,
  toolId: string
): Promise<Map<string, JsonObject[]>> {
  switch (toolId) {
    case EVOKED_FUNCTIONS: {
      return new Map([
        ["evokedFunctions", await evokedFunctionRows(database, projectId)],
      ])
    }

    case MORPHOLOGICAL_MATRIX: {
      return new Map([["matrix", await matrixRows(database, projectId)]])
    }

    case EVOKED_MORPHOLOGICAL_MATRIX: {
      return new Map([["matrix", await evokedMatrixRows(database, projectId)]])
    }

    case CONCEPT_SYNTHESIS: {
      return new Map([
        ["synthesis", await conceptSynthesisRows(database, projectId)],
      ])
    }

    case EVOKED_CONCEPT_SYNTHESIS: {
      return new Map([
        ["synthesis", await evokedConceptSynthesisRows(database, projectId)],
      ])
    }

    case FINAL_ORGAN_STRUCTURE: {
      return new Map([
        ["variants", await finalOrganStructureRows(database, projectId)],
      ])
    }

    case DRAFTING_EXECUTION: {
      return new Map([["components", await draftingRows(database, projectId)]])
    }

    case DELIVERY_TRANSMITTAL: {
      return new Map([["tdp", deliveryTransmittalRows()]])
    }

    case ASSET_MANIFEST: {
      return new Map([["assets", await assetManifestRows(database, projectId)]])
    }

    default: {
      return new Map()
    }
  }
}

function keptTables(toolId: string): TableField[] {
  return (tools.getTool(toolId)?.fields ?? []).flatMap((field) =>
    field.type === "table" && field.keptRows ? [field] : []
  )
}

// How many concepts each grid whose concepts come from another tool
// (`conceptsFrom`) holds: as many as that tool's locked grid, by field.
async function fixedConceptCounts(
  database: Reader,
  projectId: string,
  grids: ConceptGridField[]
): Promise<Map<string, number>> {
  const counts = await Promise.all(
    grids.flatMap((field) =>
      field.conceptsFrom
        ? [
            lockedConceptCount(database, projectId, field.conceptsFrom).then(
              (count) => [field.key, count] as const
            ),
          ]
        : []
    )
  )

  return new Map(counts)
}

function keptConceptGrids(toolId: string): ConceptGridField[] {
  return (tools.getTool(toolId)?.fields ?? []).flatMap((field) =>
    field.type === "conceptGrid" && field.keptRows ? [field] : []
  )
}

// The tool as shown on the project: each table that keeps the rows it
// starts on knows how many there are, so the form keeps them and their
// locked cells.
export async function withKeptRowCounts(
  database: Reader,
  projectId: string,
  shown: ToolDefinition
): Promise<ToolDefinition> {
  // A score grid knows how many groups it starts on, such as P4.3's
  // syntheses from P4.2a's concepts.
  const tool = await withScoreGridCounts(database, projectId, shown)

  const hasKept =
    keptTables(tool.id).length > 0 || keptConceptGrids(tool.id).length > 0

  if (!hasKept) {
    return tool
  }

  const kept = await keptRowsOf(database, projectId, tool.id)

  const conceptCounts = await fixedConceptCounts(
    database,
    projectId,
    keptConceptGrids(tool.id)
  )

  return {
    ...tool,
    fields: tool.fields.map((field) => {
      if (field.type === "table" && field.keptRows) {
        return {
          ...field,
          keptRows: {
            ...field.keptRows,
            count: kept.get(field.key)?.length ?? 0,
          },
        }
      }

      if (field.type === "conceptGrid" && field.keptRows) {
        return {
          ...field,
          keptRows: {
            ...field.keptRows,
            count: kept.get(field.key)?.length ?? 0,
          },
          ...(field.conceptsFrom && {
            conceptsFrom: {
              ...field.conceptsFrom,
              count: conceptCounts.get(field.key) ?? 0,
            },
          }),
        }
      }

      return field
    }),
  }
}

// What stops a submit: a kept row that is gone, or one whose locked cell
// no longer holds what the app set, each named by its row, or, in a table
// of only its kept rows (`only`), a row added after them.
export async function unmetKeptRows(
  database: Reader,
  record: { projectId: string; toolId: string; payload: JsonObject }
): Promise<FieldError[]> {
  const tables = keptTables(record.toolId)
  const grids = keptConceptGrids(record.toolId)
  const sources = await unmetScoreGridSources(database, record)

  if (tables.length === 0 && grids.length === 0) {
    return sources
  }

  const kept = await keptRowsOf(database, record.projectId, record.toolId)

  const conceptCounts = await fixedConceptCounts(
    database,
    record.projectId,
    grids
  )

  const tableErrors = tables.flatMap((table) => {
    const written = rows.parse(record.payload[table.key])
    const starts = kept.get(table.key) ?? []

    const added: FieldError[] =
      table.keptRows?.only && written.length > starts.length
        ? [
            {
              field: table.key,
              message: `Holds only the ${starts.length} rows it started on`,
            },
          ]
        : []

    return [
      ...added,
      ...starts.flatMap((start, index) => {
        const row = written[index]

        if (!row) {
          return [
            {
              field: table.key,
              message: `Row ${index + 1} was started from another tool and cannot be removed`,
            },
          ]
        }

        return (table.keptRows?.locked ?? []).flatMap((column) =>
          text.parse(row[column]) === text.parse(start[column])
            ? []
            : [
                {
                  field: table.key,
                  row: index,
                  column,
                  message: `Must stay ${text.parse(start[column])}`,
                },
              ]
        )
      }),
    ]
  })

  const gridErrors = grids.flatMap((field) => {
    const starts = kept.get(field.key) ?? []
    const value = conceptGridOf(record.payload[field.key])
    const rowCount = starts.length

    const errors: FieldError[] = []

    // Kept rows must match (same names, same order, none added/removed).
    if (rowCount > 0) {
      if (value.rows.length > rowCount) {
        errors.push({
          field: field.key,
          message: `Holds only the ${rowCount} rows it started on`,
        })
      }

      starts.forEach((start, index) => {
        const row = value.rows[index]

        if (!row) {
          errors.push({
            field: field.key,
            message: `Row ${index + 1} was started from another tool and cannot be removed`,
          })

          return
        }

        if (text.parse(row.name) !== text.parse(start.name)) {
          errors.push({
            field: field.key,
            message: `Must stay ${text.parse(start.name)}`,
          })
        }
      })

      for (const concept of value.concepts) {
        if (concept.cells.length !== rowCount) {
          errors.push({
            field: field.key,
            message: `Each ${field.conceptName} must cover all ${rowCount} functions`,
          })
          break
        }
      }

      if ((value.remarks ?? []).length > rowCount) {
        errors.push({
          field: field.key,
          message: `Remarks must match the ${rowCount} functions`,
        })
      }
    }

    // Concepts taken from another tool stay exactly that tool's concepts.
    const fixedCount = conceptCounts.get(field.key)

    if (
      field.conceptsFrom &&
      fixedCount !== undefined &&
      value.concepts.length !== fixedCount
    ) {
      errors.push({
        field: field.key,
        message: `Must keep the ${fixedCount} ${field.conceptName}s from ${field.conceptsFrom.tool}`,
      })
    }

    // Submit-time: every concept has a pick for every function, naming both.
    if (field.required && value.concepts.length === 0) {
      errors.push({
        field: field.key,
        message: `Add at least one ${field.conceptName}`,
      })
    }

    value.concepts.forEach((concept, conceptIndex) => {
      const cName = conceptNameAt(field.conceptName, conceptIndex)

      for (let i = 0; i < rowCount; i++) {
        const pick = concept.cells[i]?.pick?.trim() ?? ""

        if (pick === "") {
          const fnName = text.parse(starts[i]?.name)
          const label = fnName ? `${i + 1} · ${fnName}` : `function ${i + 1}`

          errors.push({
            field: field.key,
            message: `${cName}, ${label}: pick a principle or organ`,
          })
        }
      }
    })

    return errors
  })

  return [...sources, ...tableErrors, ...gridErrors]
}
