import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"

import { textOf } from "@/lib/cell-values"
import { finishedRows } from "@/lib/finished-rows"
import { firstById } from "@/lib/first-by-id"
import { tableOf } from "@/lib/gate"
import { isRowStarted } from "@/lib/started-rows"
import { SCOPE_AND_TWI, SOP_RELEASE } from "@/lib/tool-id"
import { sopsOf, stepsOf, type Records } from "@/lib/work-instructions"
import { safetyChecksOf } from "@/lib/work-settings"
import {
  corrections,
  RELEASE,
  releaseTable,
} from "@/workbooks/03G/release-tables"
import { NOTHING } from "@/workbooks/03G/scope-tables"
import { NO, OPEN, rowStates, totalsOf, YES } from "@/workbooks/settled-tables"

// What operators found in the instructions, and which instructions are issued: what P7.3
// works out as it is typed, what CHK-05 and CHK-06 read, and what later phases read. Pure
// functions of the saved answers.

type Payload = JsonObject | undefined

const CORRECTIONS = corrections.field.key

export const FINISH_FIRST = "Finish its lock-out, PPE and visuals first."

export const stillOpen = (id: string) => `${id} still has an open correction.`

export type Correction = {
  id: string
  // The ID of its SOP, "" for none.
  sop: string
  isOpen: boolean
  isComplete: boolean
}

export function correctionsOf(
  records: Records,
  payload: Payload = records[SOP_RELEASE]
): Correction[] {
  const states = rowStates(corrections, payload, records)

  return tableOf(payload, CORRECTIONS).map((row, index) => ({
    id: textOf(row.id) ?? "",
    sop: textOf(row.sop) ?? "",
    isOpen: row.status === OPEN && isRowStarted(corrections.field, row),
    isComplete: states[index]!.isFinished,
  }))
}

export type Release = {
  id: string
  name: string
  rev: string
  title: string
  location: string
  // Whether each of its safety checks is verified, and it has one.
  isSynced: boolean
  // Whether each of its steps is complete with a visual reference, and it has one.
  hasVisuals: boolean
  // On Yes, whatever else the row says.
  isMarkedIssued: boolean
  // Every cell to type is filled in and no correction speaks against it.
  isFilledIn: boolean
  // Issued, with nothing against it.
  isIssued: boolean
  // What is wrong at Issued?, the first thing to do.
  problem?: string
}

// One for each SOP of P7.1 as that is saved, in its order.
export function releasesOf(
  records: Records,
  payload: Payload = records[SOP_RELEASE]
): Release[] {
  const scope = records[SCOPE_AND_TWI]

  const [steps, checks] = [
    Map.groupBy(stepsOf(scope), ({ sop }) => sop),
    Map.groupBy(safetyChecksOf(records), ({ sop }) => sop),
  ]

  const open = new Set(
    correctionsOf(records, payload).flatMap(({ isOpen, sop }) =>
      isOpen ? [sop] : []
    )
  )

  const saved = firstById(
    tableOf(payload, RELEASE).map((row) => ({
      id: textOf(row.id) ?? "",
      row,
    }))
  )

  const sops = sopsOf(scope).filter(({ id }) => id !== "")

  const rows = sops.map(({ id }) => saved.get(id)?.row ?? { id })

  const finished = finishedRows(releaseTable, { [RELEASE]: rows })

  return sops.map(({ id, name, rev }, index) => {
    const row: JsonObject = rows[index]!
    const ownChecks = checks.get(id) ?? []
    const ownSteps = steps.get(id) ?? []

    const isSynced =
      ownChecks.length > 0 && ownChecks.every(({ isVerified }) => isVerified)

    const hasVisuals =
      ownSteps.length > 0 &&
      ownSteps.every(({ isComplete, hasVisual }) => isComplete && hasVisual)

    const isMarkedIssued = row.issued === YES
    const hasOpen = isMarkedIssued && open.has(id)

    const problem = hasOpen
      ? stillOpen(id)
      : isMarkedIssued && !(isSynced && hasVisuals)
        ? FINISH_FIRST
        : undefined

    const isFilledIn = finished[index]! && !hasOpen

    return {
      id,
      name,
      rev,
      title: textOf(row.title) ?? "",
      location: textOf(row.location) ?? "",
      isSynced,
      hasVisuals,
      isMarkedIssued,
      isFilledIn,
      isIssued: isFilledIn && isMarkedIssued && problem === undefined,
      problem,
    }
  })
}

const countsOf = totalsOf(corrections)

const yesOrNo = (isYes: boolean) => (isYes ? YES : NO)

export function releaseValues(
  payload: JsonObject,
  { records }: { records: Records }
): JsonObject {
  const releases = releasesOf(records, payload)
  const byId = new Map(releases.map((release) => [release.id, release]))

  return {
    ...countsOf(payload, records),
    openCorrections: String(
      correctionsOf(records, payload).filter(({ isOpen }) => isOpen).length
    ),
    [RELEASE]: tableOf(payload, RELEASE).map((row) => {
      const release = byId.get(textOf(row.id) ?? "")

      return {
        name: release?.name || NOTHING,
        rev: release?.rev || NOTHING,
        synced: yesOrNo(release?.isSynced ?? false),
        visuals: yesOrNo(release?.hasVisuals ?? false),
      }
    }),
    sopsIssued: `${releases.filter(({ isIssued }) => isIssued).length} of ${releases.length}`,
  }
}

export function releaseProblems(
  payload: JsonObject,
  { records }: { records: Records }
): FieldError[] {
  const problems = new Map(
    releasesOf(records, payload).map(({ id, problem }) => [id, problem])
  )

  return tableOf(payload, RELEASE).flatMap((row, index) => {
    const message = problems.get(textOf(row.id) ?? "")

    return message
      ? [{ field: RELEASE, row: index, column: "issued", message }]
      : []
  })
}
