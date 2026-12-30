import type { CheckedStream, UnitBalance } from "@/lib/mass-balance"
import { rounded } from "@/lib/project-limits"
import { INTERNAL, UNBALANCED } from "@/workbooks/03C/mass-balance-tables"

// Two units that do not close, each by the same amount of the same material, most likely
// share one wrong stream: the one that runs from the first to the second.

type Part = "water" | "drySolids"

export type SameGap = {
  streamId: string
  fromUnit: string
  toUnit: string
  // In kg/hr, above 0 where both units miss it, and below 0 where both have it too much.
  gaps: { part: Part; missing: number }[]
}

const parts: readonly Part[] = ["water", "drySolids"]

// Of 24.65 on both sides, what subtracting leaves behind may round one up and one down.
const toOneDecimal = (value: number) => Math.round(rounded(value) * 10) / 10

export function sameGapsOf(
  streams: readonly CheckedStream[],
  units: readonly UnitBalance[]
): SameGap[] {
  const open = new Map(
    units.flatMap((unit) =>
      unit.gate === UNBALANCED ? [[unit.unitId, unit]] : []
    )
  )

  return streams.flatMap(({ id, boundary, fromUnit, toUnit, isFinished }) => {
    const from = open.get(fromUnit)
    const to = open.get(toUnit)

    if (!isFinished || boundary !== INTERNAL || id === "" || !from || !to) {
      return []
    }

    const gaps = parts.flatMap((part) => {
      const atOutlet = toOneDecimal(from[part].inFlow - from[part].outFlow)
      const atInlet = toOneDecimal(to[part].outFlow - to[part].inFlow)

      return atOutlet !== 0 && atOutlet === atInlet
        ? [{ part, missing: atOutlet }]
        : []
    })

    return gaps.length > 0 ? [{ streamId: id, fromUnit, toUnit, gaps }] : []
  })
}
