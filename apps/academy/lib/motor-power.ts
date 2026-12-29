import type { UnitEnergy } from "@/lib/energy-balance"
import type { Machine } from "@/lib/equipment"
import type { CheckedStream } from "@/lib/mass-balance"
import { rounded } from "@/lib/project-limits"

// The motors of a new line against the energy its approved balance gives each unit
// operation. Pure functions the server and the browser share.

// What P4.1 is compared with: the approved streams and the energy of each unit of 03C.
export type ApprovedBalance = {
  streams: readonly CheckedStream[]
  units: readonly UnitEnergy[]
}

export type UnderpoweredUnit = {
  unitId: string
  // Total Power of its machines, in kW.
  power: number
  // Electrical In of the balance, in kW.
  needed: number
  machines: string[]
}

// The unit operations whose machines have less power than the balance gives them. One that
// serves two units counts in full for each. A unit with no machine, or with one that is not
// finished, is left out: the phase check names it.
export const underpoweredUnits = (
  machines: readonly Machine[],
  units: readonly Pick<UnitEnergy, "unitId" | "electricalIn">[]
): UnderpoweredUnit[] =>
  units.flatMap(({ unitId, electricalIn }) => {
    const serving = machines.filter(({ units: served }) =>
      served.includes(unitId)
    )

    if (
      electricalIn === null ||
      serving.length === 0 ||
      serving.some(({ isComplete }) => !isComplete)
    ) {
      return []
    }

    const needed = rounded(electricalIn)

    const power = rounded(
      serving.reduce((sum, { totalPower = 0 }) => sum + totalPower, 0)
    )

    return power < needed
      ? [{ unitId, power, needed, machines: serving.map(({ id }) => id) }]
      : []
  })
