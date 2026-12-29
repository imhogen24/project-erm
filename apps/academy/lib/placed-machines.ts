import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"

import { numberOf, textOf } from "@/lib/cell-values"
import { WHOLE_ABOVE_ZERO } from "@/lib/equipment"
import { finishedRows } from "@/lib/finished-rows"
import { firstById } from "@/lib/first-by-id"
import { allProblems, tableOf, type GateCheck, type GateWork } from "@/lib/gate"
import { MOST_NAMED } from "@/lib/named-problem"
import { numberText, rounded } from "@/lib/project-limits"
import {
  FINISHED_MACHINES,
  FINISHED_SIZE,
  finishedMachinesTable,
} from "@/workbooks/03F/machine-tables"
import { NOTHING, ZONES } from "@/workbooks/03F/space-tables"

export { FINISHED_MACHINES }

// Where the finished custom machines of a line stand on P6.1: what its last table works
// out as it is typed, and what CHK-07 reads. Pure functions of the saved answers and of
// what the machines sent back, which the server gives beside them.

type Payload = JsonObject | undefined

type Given = Pick<GateWork, "given">

export type MachineSize = {
  // In mm.
  length?: number
  width?: number
  height?: number
  // In kg.
  dryMass?: number
}

const MM2_IN_M2 = 1_000_000

const isCount = (value: number | undefined): value is number =>
  value !== undefined && Number.isInteger(value) && value > 0

// Length x width of so many machines, in m². Never compared as it is shown.
export const floorAreaOf = (
  { length, width }: Pick<MachineSize, "length" | "width">,
  count: number | undefined
): number | undefined =>
  length === undefined || width === undefined || !isCount(count)
    ? undefined
    : rounded((length * width * count) / MM2_IN_M2)

export const areaText = (area: number) => numberText(Number(area.toFixed(2)), 2)

// "820 x 660 x 910", or nothing while one of them is not known.
export const sizeText = ({ length, width, height }: MachineSize) =>
  length === undefined || width === undefined || height === undefined
    ? undefined
    : [length, width, height].map((each) => numberText(each)).join(" x ")

export type PlacedMachine = MachineSize & {
  id: string
  name: string
  // The layout uses the size of the finished machine, and not the planned one.
  usesFinished: boolean
  zone?: string
  floorArea?: number
  // Everything asked for is answered.
  isComplete: boolean
}

// What is wrong beyond the cells' own rules.
export const placedProblems = (payload: Payload): FieldError[] =>
  tableOf(payload, FINISHED_MACHINES).flatMap((row, index) => {
    const count = numberOf(row.count)

    return row.sizeUsed === FINISHED_SIZE &&
      count !== undefined &&
      !isCount(count)
      ? [
          {
            field: FINISHED_MACHINES,
            row: index,
            column: "count",
            message: WHOLE_ABOVE_ZERO,
          },
        ]
      : []
  })

// Every row of the table, in its order.
export function placedMachinesOf(
  payload: Payload,
  given: Given["given"]
): PlacedMachine[] {
  const sent = firstById(
    (given?.[FINISHED_MACHINES]?.rows ?? []).map((facts) => ({
      id: textOf(facts.machine) ?? "",
      facts,
    }))
  )

  const finished = finishedRows(finishedMachinesTable, payload)
  const wrong = new Set(placedProblems(payload).map(({ row }) => row))

  return tableOf(payload, FINISHED_MACHINES).map((row, index) => {
    const facts = sent.get(textOf(row.machine) ?? "")?.facts
    const usesFinished = row.sizeUsed === FINISHED_SIZE

    const size = {
      length: numberOf(facts?.length),
      width: numberOf(facts?.width),
      height: numberOf(facts?.height),
      dryMass: numberOf(facts?.dryMass),
    }

    return {
      id: textOf(row.machine) ?? "",
      name: textOf(facts?.name) ?? "",
      ...size,
      usesFinished,
      zone: usesFinished ? textOf(row.zone) : undefined,
      floorArea: usesFinished
        ? floorAreaOf(size, numberOf(row.count))
        : undefined,
      isComplete: finished[index]! && !wrong.has(index),
    }
  })
}

// The worked-out cells. Nothing without a row, so the table stays away.
export function placedValues(
  payload: JsonObject,
  given: Given["given"]
): JsonObject {
  const all = placedMachinesOf(payload, given)

  return all.length === 0
    ? {}
    : {
        [FINISHED_MACHINES]: all.map((machine) => ({
          name: machine.name || NOTHING,
          size: sizeText(machine) ?? NOTHING,
          dryMass:
            machine.dryMass === undefined
              ? NOTHING
              : numberText(machine.dryMass),
          floorArea:
            machine.floorArea === undefined
              ? NOTHING
              : areaText(machine.floorArea),
        })),
      }
}

// Whether the finished machines of each zone fit its Equip Area, for the zones that have
// one.
export function machinesFit(
  payload: Payload,
  given: Given["given"]
): ReturnType<GateCheck["run"]> {
  const placed = placedMachinesOf(payload, given).filter(
    ({ zone, floorArea }) => zone !== undefined && floorArea !== undefined
  )

  const placedIn = Map.groupBy(placed, ({ zone }) => zone)

  const zones = tableOf(payload, ZONES).flatMap((row) => {
    const id = textOf(row.id)
    const inZone = placedIn.get(id) ?? []

    if (id === undefined || inZone.length === 0) {
      return []
    }

    const needs = rounded(
      inZone.reduce((sum, { floorArea }) => sum + (floorArea ?? 0), 0)
    )

    const room = numberOf(row.equipArea)

    return [{ id, needs, fits: room !== undefined && needs <= rounded(room) }]
  })

  if (zones.length === 0) {
    return { found: "None" }
  }

  const small = zones.filter(({ fits }) => !fits)
  const more = small.length - MOST_NAMED

  return {
    found: `${zones.length - small.length} of ${zones.length}`,
    ...allProblems(
      ...small.slice(0, MOST_NAMED).map(({ id, needs }) => ({
        problem: `${id} is too small: its finished machines need ${areaText(needs)} m².`,
      })),
      more > 0 ? { problem: `And ${more} more.` } : {}
    ),
  }
}
