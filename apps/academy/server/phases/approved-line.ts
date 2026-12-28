import type { JsonObject } from "@imhogen/engine/db/schema"
import type { Reader } from "@imhogen/engine/permissions"
import { and, eq, inArray, ne } from "drizzle-orm"
import { z } from "zod"

import { toolRecords } from "@/db/schema"
import {
  basisValue,
  CUSTOM,
  drySolidsIn,
  parametersOf,
  unitOperationsOf,
} from "@/lib/design-basis"
import {
  energyBalanceOf,
  seasonalCasesOf,
  seasonalMarginOf,
  type PlantEnergy,
  type SeasonalSummary,
  type UnitEnergy,
} from "@/lib/energy-balance"
import { closureLimitOf, streamsOf, type CheckedStream } from "@/lib/mass-balance"
import { isApproved } from "@/lib/phase-state"
import { DESIGN_BASIS, ENERGY_BALANCE, MASS_BALANCE } from "@/lib/tool-id"
import { limitsOfPhase } from "@/server/limits/limits-of-phase"

import { phaseStatesOf } from "./phase-states"

const text = z.string().catch("")

const number = z.number().refine(Number.isFinite)

export type ApprovedBasisParameter = {
  id: string
  parameter: string
  value: number | null
  unit: string
}

export type ApprovedUnitOperation = {
  id: string
  name: string
  function: string
  temperature: number | null
  pressure: number | null
  buffer: string
  sourcing: string
  isCustom: boolean
}

export type ApprovedLine = {
  designBasis: {
    parameters: ApprovedBasisParameter[]
    rawFeedRate: number | undefined
    rawFeedMoisture: number | undefined
    targetProductMoisture: number | undefined
    ambientTemperature: number | undefined
    operatingHoursPerDay: number | undefined
    heatLossFactor: number | undefined
    drySolidsIn: number | undefined
  }
  units: ApprovedUnitOperation[]
  streams: CheckedStream[]
  energy: {
    units: UnitEnergy[]
    plant: PlantEnergy
    leastEvaporationHeat: number | null
  }
  seasonal: SeasonalSummary
  limits: {
    balanceClosureLimit: number
    seasonalMargin: number
  }
}

const REQUIRED_SCREENS = [DESIGN_BASIS, MASS_BALANCE, ENERGY_BALANCE] as const

// The process line as the supervisor approved it in phase 03C, for later phases such
// as P4 Equipment and utilities (which sizes on `seasonal.peak`). Uses the kept
// answers and limits, and returns undefined while 03C is not approved (including while
// open for a change) or has no records. Checks nobody: the caller has opened the
// project.
export async function approvedLine(
  database: Reader,
  projectId: string
): Promise<ApprovedLine | undefined> {
  const phase = (await phaseStatesOf(database, [projectId])).find(
    ({ workbook }) => workbook === "03C"
  )

  if (!phase || !isApproved(phase.state)) {
    return undefined
  }

  const rows = await database
    .select({ toolId: toolRecords.toolId, payload: toolRecords.payload })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        inArray(toolRecords.toolId, [...REQUIRED_SCREENS]),
        ne(toolRecords.state, "void")
      )
    )

  const byTool = new Map<string, JsonObject>(
    rows.map(({ toolId, payload }) => [toolId, payload])
  )

  const p31 = byTool.get(DESIGN_BASIS)
  const p32 = byTool.get(MASS_BALANCE)
  const p33 = byTool.get(ENERGY_BALANCE)

  if (!p31 || !p32 || !p33) {
    return undefined
  }

  const limits = await limitsOfPhase(database, phase)
  const balanceClosureLimit = closureLimitOf(limits)
  const seasonalMargin = seasonalMarginOf(limits)

  const parameters: ApprovedBasisParameter[] = parametersOf(p31).map(
    ({ id, row }) => {
      const parsed = number.safeParse(row.value)

      return {
        id,
        parameter: text.parse(row.parameter).trim(),
        value: parsed.success ? parsed.data : null,
        unit: text.parse(row.unit).trim(),
      }
    }
  )

  const units: ApprovedUnitOperation[] = unitOperationsOf(p31).map(
    ({ id, row }) => {
      const temp = number.safeParse(row.temperature)
      const press = number.safeParse(row.pressure)
      const sourcing = text.parse(row.sourcing).trim()

      return {
        id,
        name: text.parse(row.name).trim(),
        function: text.parse(row.function).trim(),
        temperature: temp.success ? temp.data : null,
        pressure: press.success ? press.data : null,
        buffer: text.parse(row.buffer).trim(),
        sourcing,
        isCustom: sourcing === CUSTOM,
      }
    }
  )

  const streams = streamsOf(p32, p31).filter((stream) => stream.isFinished)

  const energy = energyBalanceOf(p33, p31, p32, balanceClosureLimit, streams)

  const seasonal = seasonalCasesOf(p33, p31, p32, limits, {
    streams,
    energy,
  })

  return {
    designBasis: {
      parameters,
      rawFeedRate: basisValue(p31, "PDB-01"),
      rawFeedMoisture: basisValue(p31, "PDB-02"),
      targetProductMoisture: basisValue(p31, "PDB-03"),
      ambientTemperature: basisValue(p31, "PDB-04"),
      operatingHoursPerDay: basisValue(p31, "PDB-05"),
      heatLossFactor: basisValue(p31, "PDB-06"),
      drySolidsIn: drySolidsIn(p31),
    },
    units,
    streams,
    energy: {
      units: energy.units,
      plant: energy.plant,
      leastEvaporationHeat: energy.leastEvaporationHeat,
    },
    seasonal,
    limits: {
      balanceClosureLimit,
      seasonalMargin,
    },
  }
}
