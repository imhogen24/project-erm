import type { JsonObject } from "@imhogen/engine/db/schema"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import type { Column } from "@imhogen/engine/tools/define-tool"
import { describe, expect, it } from "vitest"

import { tableOf, type GateCheck, type GateWork } from "@/lib/gate"
import { liveValues, problemsIn } from "@/lib/live-values"
import {
  limitFieldsOf,
  limitsFrom,
  startingLimits,
  type LimitsNow,
} from "@/lib/project-limits"
import {
  EQUIPMENT_SCHEDULE,
  SITE_UTILITY_BALANCE,
  UTILITY_INFRA_CIVIL,
} from "@/lib/tool-id"
import "@/lib/tools"
import {
  ABOVE_ZERO,
  LOAD_FACTOR_RANGE,
  POWER_FACTOR_RANGE,
  POWER_SUPPLY_NOT_SET,
  utilityBalanceOf,
  WATER_SUPPLY_NOT_SET,
  ZERO_OR_MORE,
} from "@/lib/utility-balance"
import {
  sampleSchedule,
  sampleUtilityBalance,
  sampleUtilityInfra,
} from "@/scripts/db/seed-equipment"
import { EQUIPMENT } from "@/workbooks/03D/equipment"
import { gate } from "@/workbooks/03D/gate"
import {
  CIVIL_TIES,
  DEFICIT,
  DRAFT,
  EQUIPMENT_DEMAND,
  INFRASTRUCTURE,
  infrastructureTable,
  LOCKED,
  OTHER_CONSUMERS,
  OTHER_KIND,
  PENDING,
  SITE_ADEQUACY,
  siteAdequacyTable,
  TOTAL_DEMAND,
  WATER_FILTER,
  WATER_TANK,
  WITHIN_SUPPLY,
} from "@/workbooks/03D/utilities"

const sampleLimits: LimitsNow = limitsFrom({
  site_power_supply: 120,
  site_water_supply: 6,
})

const schedule = withGivenIds(EQUIPMENT_SCHEDULE, undefined, sampleSchedule)

const balance = withGivenIds(
  SITE_UTILITY_BALANCE,
  undefined,
  sampleUtilityBalance
)

const infra = withGivenIds(UTILITY_INFRA_CIVIL, undefined, sampleUtilityInfra)

const sampleRecords = (
  overrides: GateWork["records"] = {}
): GateWork["records"] => ({
  [EQUIPMENT_SCHEDULE]: schedule,
  [SITE_UTILITY_BALANCE]: balance,
  [UTILITY_INFRA_CIVIL]: infra,
  ...overrides,
})

const checkOf = (id: string): GateCheck =>
  gate.checks.find((each) => each.id === id)!

const withRow = (
  payload: JsonObject,
  key: string,
  id: string,
  change: Record<string, JsonObject[string] | undefined>
): JsonObject => ({
  ...payload,
  [key]: tableOf(payload, key).map((row): JsonObject =>
    row.id === id
      ? Object.fromEntries(
          Object.entries({ ...row, ...change }).flatMap(([col, value]) =>
            value === undefined ? [] : [[col, value] as const]
          )
        )
      : row
  ),
})

const liveOf = (
  toolId: string,
  values: JsonObject,
  around: GateWork
): JsonObject => liveValues(toolId, values, around)!

describe("Site Utility Balance calculations", () => {
  it("computes every sample consumer row and total demand from the sheet", () => {
    const result = utilityBalanceOf(sampleRecords(), sampleLimits)

    const byId = (id: string) =>
      [...result.equipment, ...result.other].find((each) => each.id === id)!

    expect(byId("EQ-01")).toMatchObject({
      installedKw: 3,
      loadFactor: 0.85,
      runningKw: 2.55,
      apparentKva: 3,
    })
    expect(byId("EQ-03")).toMatchObject({
      installedKw: 15,
      loadFactor: 0.9,
      runningKw: 13.5,
      apparentKva: 15.882353,
    })
    expect(byId("EQ-05")).toMatchObject({
      installedKw: 7.5,
      loadFactor: 0.75,
      runningKw: 5.625,
      apparentKva: 6.617647,
    })
    expect(byId("EQ-07")).toMatchObject({
      installedKw: 0,
      loadFactor: 0,
      runningKw: 0,
      apparentKva: 0,
    })
    expect(byId("EQ-10")).toMatchObject({
      installedKw: 18.5,
      loadFactor: 0.92,
      runningKw: 17.02,
      apparentKva: 20.023529,
    })
    expect(byId("AUX-01")).toMatchObject({
      installedKw: 5.5,
      loadFactor: 0.65,
      runningKw: 3.575,
      apparentKva: 4.205882,
    })

    expect(result.running).toEqual({
      installedKw: 65.7,
      runningKw: 56.04,
      apparentKva: 65.929412,
      water: 4.3,
      air: 22,
      thermal: 310,
    })

    expect(result.peak).toEqual({
      installedKw: 65.7,
      runningKw: 64.446,
      apparentKva: 75.818824,
      water: 4.945,
      air: 25.3,
      thermal: 356.5,
    })

    expect(result.power).toMatchObject({
      peak: 75.818824,
      supply: 120,
      spare: 44.181176,
      result: WITHIN_SUPPLY,
    })
    expect(result.water).toMatchObject({
      peak: 4.945,
      supply: 6,
      spare: 1.055,
      result: WITHIN_SUPPLY,
    })
  })

  it("formats live tables for the sample, deficits, peak equal to supply, and unset supply", () => {
    const live = liveOf(SITE_UTILITY_BALANCE, balance, {
      records: sampleRecords(),
      limits: sampleLimits,
    })

    expect(live[TOTAL_DEMAND]).toEqual([
      {
        demand: "Running",
        installedKw: "65.7",
        runningKw: "56.04",
        apparentKva: "65.929",
        water: "4.3",
        air: "22",
        thermal: "310",
      },
      {
        demand: "Peak",
        installedKw: "65.7",
        runningKw: "64.446",
        apparentKva: "75.819",
        water: "4.945",
        air: "25.3",
        thermal: "356.5",
      },
    ])

    expect(live[SITE_ADEQUACY]).toEqual([
      {
        utility: "Electrical Power",
        peakDemand: "75.819",
        unit: "kVA",
        siteSupply: "120",
        spareMargin: "44.181",
        utilization: "63.2%",
        result: WITHIN_SUPPLY,
      },
      {
        utility: "Process & CIP Water",
        peakDemand: "4.945",
        unit: "m³/hr",
        siteSupply: "6",
        spareMargin: "1.055",
        utilization: "82.4%",
        result: WITHIN_SUPPLY,
      },
    ])

    // Site power supply 75 -> Deficit, 0.818824 over.
    const tightPower = utilityBalanceOf(sampleRecords(), {
      ...sampleLimits,
      site_power_supply: 75,
    })

    expect(tightPower.power).toMatchObject({
      peak: 75.818824,
      supply: 75,
      spare: -0.818824,
      result: DEFICIT,
    })

    // Power factor 0.5 -> 128.892 kVA, Deficit, 8.892 over.
    const lowPf = utilityBalanceOf(
      sampleRecords({
        [SITE_UTILITY_BALANCE]: { ...balance, powerFactor: 0.5 },
      }),
      sampleLimits
    )

    expect(lowPf.power).toMatchObject({
      peak: 128.892,
      supply: 120,
      spare: -8.892,
      result: DEFICIT,
    })

    // Water of EQ-01 at 3.5 -> 6.44 m³/hr, Deficit, 0.44 over.
    const highWater = utilityBalanceOf(
      sampleRecords({
        [SITE_UTILITY_BALANCE]: withRow(balance, EQUIPMENT_DEMAND, "EQ-01", {
          water: 3.5,
        }),
      }),
      sampleLimits
    )

    expect(highWater.water).toMatchObject({
      peak: 6.44,
      supply: 6,
      spare: -0.44,
      result: DEFICIT,
    })

    // Peak equal to supply -> Within supply.
    const exactSupply = utilityBalanceOf(sampleRecords(), {
      ...sampleLimits,
      site_power_supply: 75.818824,
      site_water_supply: 4.945,
    })

    expect(exactSupply.power).toMatchObject({ spare: 0, result: WITHIN_SUPPLY })
    expect(exactSupply.water).toMatchObject({ spare: 0, result: WITHIN_SUPPLY })

    // Unset supply limits -> Not set and "-".
    const unsetLive = liveOf(SITE_UTILITY_BALANCE, balance, {
      records: sampleRecords(),
      limits: startingLimits,
    })

    expect(unsetLive[SITE_ADEQUACY]).toEqual([
      {
        utility: "Electrical Power",
        peakDemand: "75.819",
        unit: "kVA",
        siteSupply: "Not set",
        spareMargin: "-",
        utilization: "-",
        result: "-",
      },
      {
        utility: "Process & CIP Water",
        peakDemand: "4.945",
        unit: "m³/hr",
        siteSupply: "Not set",
        spareMargin: "-",
        utilization: "-",
        result: "-",
      },
    ])
  })

  it("ignores removed machines and counts missing or invalid numbers as nothing in sums", () => {
    const withoutGrater: JsonObject = {
      ...schedule,
      [EQUIPMENT]: tableOf(schedule, EQUIPMENT).filter(
        ({ id }) => id !== "EQ-03"
      ),
    }

    const afterRemove = utilityBalanceOf(
      sampleRecords({ [EQUIPMENT_SCHEDULE]: withoutGrater }),
      sampleLimits
    )

    expect(afterRemove.equipment.map(({ id }) => id)).not.toContain("EQ-03")
    // EQ-03 had 15 kW installed, 13.5 kW running, 0.2 m³/hr water.
    expect(afterRemove.running.installedKw).toBe(50.7)
    expect(afterRemove.running.runningKw).toBe(42.54)
    expect(afterRemove.running.water).toBe(4.1)

    // Invalid load factor and negative water count as nothing in sums.
    const invalidBalance = withRow(balance, EQUIPMENT_DEMAND, "EQ-01", {
      loadFactor: 1.5,
      water: -2,
    })

    const withInvalid = utilityBalanceOf(
      sampleRecords({ [SITE_UTILITY_BALANCE]: invalidBalance }),
      sampleLimits
    )

    expect(withInvalid.running.runningKw).toBe(53.49)
    expect(withInvalid.running.water).toBe(2.1)
  })
})

describe("Utility Infra & Civil sizing", () => {
  it("computes needed at peak, combined capacities, per-filter capacities, and Other rows", () => {
    const live = liveOf(UTILITY_INFRA_CIVIL, infra, {
      records: sampleRecords(),
      limits: sampleLimits,
    })

    expect(live[INFRASTRUCTURE]).toEqual([
      { unit: "m³", needed: "29.67", bigEnough: "Yes" },
      { unit: "kVA", needed: "94.774", bigEnough: "Yes" },
      { unit: "Nm³/hr", needed: "25.3", bigEnough: "Yes" },
      { unit: "m³/hr", needed: "4.945", bigEnough: "Yes" },
    ])
    expect(live.infraLocked).toBe("4 of 4")
    expect(live.civilConfirmed).toBe("4 of 4")

    // One tank of 29 -> No.
    const smallTank = withRow(infra, INFRASTRUCTURE, "INF-01", {
      sizedCapacity: 29,
    })

    expect(
      tableOf(
        liveOf(UTILITY_INFRA_CIVIL, smallTank, {
          records: sampleRecords({ [UTILITY_INFRA_CIVIL]: smallTank }),
          limits: sampleLimits,
        }),
        INFRASTRUCTURE
      )[0]
    ).toEqual({ unit: "m³", needed: "29.67", bigEnough: "No" })

    // Two tanks of 15 -> both Yes.
    const splitTanks: JsonObject = {
      ...infra,
      [INFRASTRUCTURE]: [
        ...tableOf(infra, INFRASTRUCTURE).map((row) =>
          row.id === "INF-01" ? { ...row, sizedCapacity: 15 } : row
        ),
        {
          id: "INF-05",
          subsystem: "Secondary Water Buffer Tank",
          kind: WATER_TANK,
          designBasis: "Split 6-hr autonomy",
          sizedCapacity: 15,
          details: "HDPE",
          interface: "DN50 Header",
          owner: "DE",
          scopeBoundary: "S03 Spec Only",
          status: LOCKED,
        },
      ],
    }

    const splitLive = liveOf(UTILITY_INFRA_CIVIL, splitTanks, {
      records: sampleRecords({ [UTILITY_INFRA_CIVIL]: splitTanks }),
      limits: sampleLimits,
    })

    expect(splitLive[INFRASTRUCTURE]).toMatchObject([
      { unit: "m³", needed: "29.67", bigEnough: "Yes" },
      { unit: "kVA", needed: "94.774", bigEnough: "Yes" },
      { unit: "Nm³/hr", needed: "25.3", bigEnough: "Yes" },
      { unit: "m³/hr", needed: "4.945", bigEnough: "Yes" },
      { unit: "m³", needed: "29.67", bigEnough: "Yes" },
    ])

    // Water storage time of 8 hours -> 39.56 m³ needed, so 30 is No.
    const eightHours = liveOf(UTILITY_INFRA_CIVIL, infra, {
      records: sampleRecords(),
      limits: { ...sampleLimits, water_storage_time: 8 },
    })

    expect(tableOf(eightHours, INFRASTRUCTURE)[0]).toEqual({
      unit: "m³",
      needed: "39.56",
      bigEnough: "No",
    })

    // Water filter is compared per filter alone, never summed.
    const twoSmallFilters: JsonObject = {
      ...infra,
      [INFRASTRUCTURE]: [
        ...tableOf(infra, INFRASTRUCTURE).map((row) =>
          row.id === "INF-04" ? { ...row, sizedCapacity: 3 } : row
        ),
        {
          id: "INF-05",
          subsystem: "Second Inline Filter",
          kind: WATER_FILTER,
          designBasis: "Secondary polishing",
          sizedCapacity: 3,
          details: "25 micron",
          interface: "Outlet",
          owner: "DE",
          scopeBoundary: "OEM",
          status: LOCKED,
        },
      ],
    }

    const filterLive = liveOf(UTILITY_INFRA_CIVIL, twoSmallFilters, {
      records: sampleRecords({ [UTILITY_INFRA_CIVIL]: twoSmallFilters }),
      limits: sampleLimits,
    })

    const filterRows = tableOf(filterLive, INFRASTRUCTURE)

    expect(filterRows[3]).toMatchObject({
      unit: "m³/hr",
      needed: "4.945",
      bigEnough: "No",
    })
    expect(filterRows[4]).toMatchObject({
      unit: "m³/hr",
      needed: "4.945",
      bigEnough: "No",
    })

    // Kind Other shows "-" and is still complete without Sized Capacity.
    const withOther = withRow(infra, INFRASTRUCTURE, "INF-04", {
      kind: OTHER_KIND,
      sizedCapacity: undefined,
    })

    const otherLive = liveOf(UTILITY_INFRA_CIVIL, withOther, {
      records: sampleRecords({ [UTILITY_INFRA_CIVIL]: withOther }),
      limits: sampleLimits,
    })

    expect(tableOf(otherLive, INFRASTRUCTURE)[3]).toEqual({
      unit: "-",
      needed: "-",
      bigEnough: "-",
    })
    expect(otherLive.infraLocked).toBe("4 of 4")
  })
})

describe("wrong answer messages", () => {
  it("reports every out-of-range value on P4.3, P4.4 and the new limits", () => {
    expect(
      problemsIn(SITE_UTILITY_BALANCE, {
        ...balance,
        powerFactor: 1.2,
      })
    ).toEqual([{ field: "powerFactor", message: POWER_FACTOR_RANGE }])

    expect(
      problemsIn(SITE_UTILITY_BALANCE, {
        ...balance,
        powerFactor: 0.4,
      })
    ).toEqual([{ field: "powerFactor", message: POWER_FACTOR_RANGE }])

    expect(
      problemsIn(
        SITE_UTILITY_BALANCE,
        withRow(balance, EQUIPMENT_DEMAND, "EQ-01", {
          loadFactor: 1.5,
          water: -1,
          air: -0.5,
          thermal: -10,
        })
      )
    ).toEqual([
      {
        field: EQUIPMENT_DEMAND,
        row: 0,
        column: "loadFactor",
        message: LOAD_FACTOR_RANGE,
      },
      { field: EQUIPMENT_DEMAND, row: 0, column: "water", message: ZERO_OR_MORE },
      { field: EQUIPMENT_DEMAND, row: 0, column: "air", message: ZERO_OR_MORE },
      {
        field: EQUIPMENT_DEMAND,
        row: 0,
        column: "thermal",
        message: ZERO_OR_MORE,
      },
    ])

    expect(
      problemsIn(
        SITE_UTILITY_BALANCE,
        withRow(balance, OTHER_CONSUMERS, "AUX-01", {
          installedKw: -1,
          loadFactor: -0.1,
        })
      )
    ).toEqual([
      {
        field: OTHER_CONSUMERS,
        row: 0,
        column: "installedKw",
        message: ZERO_OR_MORE,
      },
      {
        field: OTHER_CONSUMERS,
        row: 0,
        column: "loadFactor",
        message: LOAD_FACTOR_RANGE,
      },
    ])

    expect(
      problemsIn(
        UTILITY_INFRA_CIVIL,
        withRow(infra, INFRASTRUCTURE, "INF-01", { sizedCapacity: 0 })
      )
    ).toEqual([
      {
        field: INFRASTRUCTURE,
        row: 0,
        column: "sizedCapacity",
        message: ABOVE_ZERO,
      },
    ])

    expect(
      problemsIn(
        UTILITY_INFRA_CIVIL,
        withRow(infra, INFRASTRUCTURE, "INF-01", {
          kind: OTHER_KIND,
          sizedCapacity: 0,
        })
      )
    ).toEqual([])

    // Limit validation messages.
    expect(
      limitFieldsOf("peak_startup_factor").safeParse({
        value: "0.9",
        reason: "Test",
      }).error?.issues[0]?.message
    ).toBe("Enter a number from 1 to 3.")
    expect(
      limitFieldsOf("water_storage_time").safeParse({
        value: "100",
        reason: "Test",
      }).error?.issues[0]?.message
    ).toBe("Enter a number from 1 to 72.")
    expect(
      limitFieldsOf("generator_size_factor").safeParse({
        value: "3.5",
        reason: "Test",
      }).error?.issues[0]?.message
    ).toBe("Enter a number from 1 to 3.")
    expect(
      limitFieldsOf("site_power_supply").safeParse({
        value: "0",
        reason: "Test",
      }).error?.issues[0]?.message
    ).toBe("Enter a number above 0.")
  })
})

describe("PG-4 checks CHK-04 to CHK-08", () => {
  it("all pass on the sample with expected found values and notes", () => {
    const work: GateWork = { records: sampleRecords(), limits: sampleLimits }

    expect(checkOf("CHK-04").run(work)).toEqual({
      found: "11 of 11 consumers, 56.04 kW running",
    })
    expect(checkOf("CHK-05").run(work)).toEqual({
      found: "75.819 kVA",
      note: "44.181 below the supply",
    })
    expect(checkOf("CHK-06").run(work)).toEqual({
      found: "4.945 m³/hr",
      note: "1.055 below the supply",
    })
    expect(checkOf("CHK-07").run(work)).toEqual({
      found: "4 of 4 locked",
    })
    expect(checkOf("CHK-08").run(work)).toEqual({
      found: "4 of 4 confirmed",
    })
  })

  it("CHK-04 names incomplete rows, missing other consumers, missing power factor, and caps at 5", () => {
    const badEq4 = withRow(balance, EQUIPMENT_DEMAND, "EQ-04", {
      loadFactor: undefined,
    })

    expect(
      checkOf("CHK-04").run({
        records: sampleRecords({ [SITE_UTILITY_BALANCE]: badEq4 }),
        limits: sampleLimits,
      })
    ).toEqual({
      found: "10 of 11 consumers, 54.17 kW running",
      problem: "Not complete: EQ-04.",
    })

    const withoutPf = Object.fromEntries(
      Object.entries(balance).filter(([key]) => key !== "powerFactor")
    )

    expect(
      checkOf("CHK-04").run({
        records: sampleRecords({
          [SITE_UTILITY_BALANCE]: {
            ...withoutPf,
            [OTHER_CONSUMERS]: [],
          },
        }),
        limits: sampleLimits,
      }).problem
    ).toBe(
      "Add at least 1 other consumer. The plant power factor is not filled in."
    )

    // Unstarted P4.3 caps named incomplete rows at 5 + "and 5 more".
    expect(
      checkOf("CHK-04").run({
        records: sampleRecords({ [SITE_UTILITY_BALANCE]: undefined }),
        limits: sampleLimits,
      }).problem
    ).toBe(
      "Not complete: EQ-01, EQ-02, EQ-03, EQ-04, EQ-05 and 5 more. Add at least 1 other consumer. The plant power factor is not filled in."
    )
  })

  it("CHK-05 and CHK-06 fail when over supply or unset, and pass when peak equals supply", () => {
    expect(
      checkOf("CHK-05").run({
        records: sampleRecords(),
        limits: { ...sampleLimits, site_power_supply: 75 },
      })
    ).toEqual({
      found: "75.819 kVA",
      problem:
        "The line needs 75.819 kVA at peak, 0.819 over the site power supply.",
    })

    expect(
      checkOf("CHK-05").run({
        records: sampleRecords(),
        limits: startingLimits,
      })
    ).toEqual({
      found: "75.819 kVA",
      problem: POWER_SUPPLY_NOT_SET,
    })

    expect(
      checkOf("CHK-05").run({
        records: sampleRecords(),
        limits: { ...sampleLimits, site_power_supply: 75.818824 },
      })
    ).toEqual({ found: "75.819 kVA" })

    const highWater = withRow(balance, EQUIPMENT_DEMAND, "EQ-01", {
      water: 3.5,
    })

    expect(
      checkOf("CHK-06").run({
        records: sampleRecords({ [SITE_UTILITY_BALANCE]: highWater }),
        limits: sampleLimits,
      })
    ).toEqual({
      found: "6.44 m³/hr",
      problem:
        "The line needs 6.44 m³/hr at peak, 0.44 over the site water supply.",
    })

    expect(
      checkOf("CHK-06").run({
        records: sampleRecords(),
        limits: startingLimits,
      })
    ).toEqual({
      found: "4.945 m³/hr",
      problem: WATER_SUPPLY_NOT_SET,
    })

    expect(
      checkOf("CHK-06").run({
        records: sampleRecords(),
        limits: { ...sampleLimits, site_water_supply: 4.945 },
      })
    ).toEqual({ found: "4.945 m³/hr" })
  })

  it("CHK-07 reports too few rows, incomplete, too small, and not locked together", () => {
    const brokenInfra: JsonObject = {
      ...infra,
      [INFRASTRUCTURE]: [
        {
          ...tableOf(infra, INFRASTRUCTURE)[0]!,
          sizedCapacity: 29,
        },
        {
          ...tableOf(infra, INFRASTRUCTURE)[1]!,
          details: "",
        },
        {
          ...tableOf(infra, INFRASTRUCTURE)[2]!,
          status: DRAFT,
        },
      ],
    }

    expect(
      checkOf("CHK-07").run({
        records: sampleRecords({ [UTILITY_INFRA_CIVIL]: brokenInfra }),
        limits: sampleLimits,
      })
    ).toEqual({
      found: "1 of 3 locked",
      problem:
        "Only 3 of 4 rows. Not complete: INF-02. Too small for the peak: INF-01. Not locked: INF-03.",
    })

    // Kind Other passes CHK-07 without Sized Capacity.
    const withOther = withRow(infra, INFRASTRUCTURE, "INF-04", {
      kind: OTHER_KIND,
      sizedCapacity: undefined,
    })

    expect(
      checkOf("CHK-07").run({
        records: sampleRecords({ [UTILITY_INFRA_CIVIL]: withOther }),
        limits: sampleLimits,
      })
    ).toEqual({ found: "4 of 4 locked" })
  })

  it("CHK-08 reports too few rows, incomplete, removed machine pick, and not confirmed", () => {
    const brokenCivil: JsonObject = {
      ...infra,
      [CIVIL_TIES]: [
        tableOf(infra, CIVIL_TIES)[0]!,
        {
          ...tableOf(infra, CIVIL_TIES)[1]!,
          excludedScope: "",
        },
        {
          ...tableOf(infra, CIVIL_TIES)[3]!,
          status: PENDING,
        },
      ],
    }

    expect(
      checkOf("CHK-08").run({
        records: sampleRecords({ [UTILITY_INFRA_CIVIL]: brokenCivil }),
        limits: sampleLimits,
      })
    ).toEqual({
      found: "1 of 3 confirmed",
      problem: "Only 3 of 4 rows. Not complete: CIV-02. Not confirmed: CIV-04.",
    })

    // Removing EQ-08 from P4.1 makes CIV-04 incomplete.
    const withoutFurnace: JsonObject = {
      ...schedule,
      [EQUIPMENT]: tableOf(schedule, EQUIPMENT).filter(
        ({ id }) => id !== "EQ-08"
      ),
    }

    expect(
      checkOf("CHK-08").run({
        records: sampleRecords({ [EQUIPMENT_SCHEDULE]: withoutFurnace }),
        limits: sampleLimits,
      })
    ).toEqual({
      found: "3 of 4 confirmed",
      problem: "Not complete: CIV-04.",
    })
  })
})

describe("a power factor that is missing or out of range", () => {
  const withFactor = (powerFactor: number | null): GateWork => ({
    records: sampleRecords({
      [SITE_UTILITY_BALANCE]: { ...balance, powerFactor },
    }),
    limits: sampleLimits,
  })

  it.each([
    [1.2, "The plant power factor must be from 0.5 to 1."],
    [null, "The plant power factor is not filled in."],
  ])("of %s leaves the apparent power unknown, never 0", (factor, problem) => {
    const work = withFactor(factor)

    const live = liveOf(
      SITE_UTILITY_BALANCE,
      work.records[SITE_UTILITY_BALANCE]!,
      work
    )

    expect(live[TOTAL_DEMAND]).toMatchObject([
      { runningKw: "56.04", apparentKva: "-", water: "4.3", thermal: "310" },
      { runningKw: "64.446", apparentKva: "-", water: "4.945", air: "25.3" },
    ])
    expect(live[SITE_ADEQUACY]).toMatchObject([
      {
        peakDemand: "-",
        siteSupply: "120",
        spareMargin: "-",
        utilization: "-",
        result: "-",
      },
      { peakDemand: "4.945", result: WITHIN_SUPPLY },
    ])
    expect(
      tableOf(liveOf(UTILITY_INFRA_CIVIL, infra, work), INFRASTRUCTURE)
    ).toMatchObject([
      { needed: "29.67", bigEnough: "Yes" },
      { needed: "-", bigEnough: "-" },
      { needed: "25.3", bigEnough: "Yes" },
      { needed: "4.945", bigEnough: "Yes" },
    ])
    expect(checkOf("CHK-05").run(work)).toEqual({ found: "-", problem })
    expect(checkOf("CHK-06").run(work).problem).toBeUndefined()
    expect(checkOf("CHK-07").run(work).problem).toBe(problem)
    expect(
      checkOf("CHK-05").run({
        ...work,
        limits: { ...sampleLimits, site_power_supply: null },
      }).problem
    ).toBe(POWER_SUPPLY_NOT_SET)
  })
})

describe("the words Deficit and No", () => {
  it("are drawn the same way, as text in the colour of a bad result", () => {
    const columnOf = (table: { columns: Column[] }, key: string) =>
      table.columns.find((column) => column.key === key)

    expect(columnOf(siteAdequacyTable, "result")).toMatchObject({
      wraps: true,
      tones: { [DEFICIT]: "bad" },
      warnsOn: [DEFICIT],
    })
    expect(columnOf(infrastructureTable, "bigEnough")).toMatchObject({
      wraps: true,
      tones: { No: "bad" },
      warnsOn: ["No"],
    })
  })
})
