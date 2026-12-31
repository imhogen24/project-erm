import { describe, expect, it } from "vitest"

import { plans } from "@/db/plans"
import { closingFees, ghsText, shareOf } from "@/lib/closing-fee"
import { columnToShow, NO, rowGroups, type Comparison } from "@/lib/comparison"
import {
  firstLength,
  longPassSaving,
  planPrices,
  plansOnSale,
} from "@/lib/plan-prices"
import { phaseTitle, routes } from "@/lib/project-routes"
import {
  closingFeeParts,
  closingFeeRows,
  comparePlans,
  handInShown,
  planCells,
  plansDescription,
  publicComparison,
  routeCells,
  START_HREF,
  SUPERVISOR_HREF,
  whatWorks,
} from "@/lib/website"

const none = { capstone_pro: false, studio_ai: false }

const pro = { capstone_pro: true, studio_ai: false }

const both = { capstone_pro: true, studio_ai: true }

const cellsOf = ({ rows }: Comparison, name: string) => {
  const row = rows.find((each) => each.name === name)

  if (!row) {
    throw new Error(`No row ${name}`)
  }

  return row.cells
}

describe("the plans on the website", () => {
  const free = plans.academy_free.limits
  const paid = [plans.capstone_pro.limits, plans.studio_ai.limits]

  it("shows every row that works, for a workspace that has all three", () => {
    const { columns, rows } = comparePlans(plans, both)

    expect(columns.map(({ name }) => name)).toEqual([
      "Academy Free",
      "Capstone Pro",
      "Studio AI",
    ])

    expect(rows.map(({ name, cells }) => [name, ...cells])).toEqual([
      [
        "For",
        "One team, one project",
        "Larger teams and more projects",
        "Departments and organisations",
      ],
      [
        "Price",
        "Free until the last phase",
        "GHS\u00a0400 for 16 weeks, GHS\u00a0700 for 32 weeks",
        "GHS\u00a0800 for 16 weeks, GHS\u00a01,400 for 32 weeks",
      ],
      [
        "Closing fee, once per project",
        "GHS 200, or GHS 320 for research with a linked design",
        "Included",
        "Included",
      ],
      ["Active projects", "1", "3", "No limit"],
      ["Students in a team", "Up to 4", "No limit", "No limit"],
      ["Every phase, with your supervisor's approval", "Yes", "Yes", "Yes"],
      ["Supervisor's account", "Free", "Free", "Free"],
      ["Standards and methods lookup", "Yes", "Yes", "Yes"],
      ["Download your data", "Yes", "Yes", "Yes"],
      ["PDFs of your screens", "With a watermark", "Clean", "Clean"],
      ["Several supervisors", NO, "Yes", "Yes"],
      ["Import data", NO, "Yes", "Yes"],
      ["Completeness check", NO, "Yes", "Yes"],
      ["Meeting calendar", NO, "Yes", "Yes"],
      ["Email builder", NO, "Yes", "Yes"],
      ["Own standards library", NO, NO, "Yes"],
      ["Team overview", NO, NO, "Yes"],
      ["Client portal", NO, NO, "Yes"],
    ])
  })

  it("leaves out a plan that is not asked for, and a row that no plan shown has", () => {
    const namesOf = ({ columns }: Comparison) => columns.map(({ name }) => name)

    expect(namesOf(comparePlans(plans, none))).toEqual(["Academy Free"])
    expect(namesOf(comparePlans(plans, pro))).toEqual([
      "Academy Free",
      "Capstone Pro",
    ])

    const rowsWithPro = comparePlans(plans, pro).rows.map(({ name }) => name)

    expect(rowsWithPro).toContain("Email builder")

    for (const { name, cells } of comparePlans(plans, pro).rows) {
      expect(new Set(cells), name).not.toEqual(new Set([NO]))
    }

    // Only Studio AI has it.
    expect(rowsWithPro).not.toContain("Client portal")
  })

  it("leaves out a row for every plan while it does not work, and shows it once it does", () => {
    const rowsOf = (works = whatWorks) =>
      comparePlans(plans, both, works).rows.map(({ name }) => name)

    for (const [name, needs] of [
      ["AI helpers", "aiHelpers"],
      ["AI suggestions from minutes", "aiMinutesSuggestions"],
      ["Client portal", "clientPortal"],
      ["Download your data", "dataDownload"],
    ] as const) {
      expect(rowsOf({ ...whatWorks, [needs]: false })).not.toContain(name)
      expect(rowsOf({ ...whatWorks, [needs]: true })).toContain(name)
    }

    expect(rowsOf()).not.toContain("AI helpers")
    expect(rowsOf()).not.toContain("AI suggestions from minutes")
  })

  it("follows every limit of db/plans.ts, whichever way it is set", () => {
    const switches = {
      "Several supervisors": "severalSupervisors",
      "Import data": "dataImport",
      "Completeness check": "completenessCheck",
      "Meeting calendar": "meetingCalendar",
      "Email builder": "emailBuilder",
      "AI helpers": "aiHelpers",
      "AI suggestions from minutes": "aiMinutesSuggestions",
      "Own standards library": "ownStandardsLibrary",
      "Team overview": "teamOverview",
      "Client portal": "clientPortal",
    } as const

    const works = { ...whatWorks, aiHelpers: true, aiMinutesSuggestions: true }

    for (const [name, limit] of Object.entries(switches)) {
      expect(cellsOf(comparePlans(plans, both, works), name), name).toEqual(
        [free, ...paid].map((limits) => (limits[limit] ? "Yes" : NO))
      )

      const turned = comparePlans(
        {
          ...plans,
          academy_free: {
            ...plans.academy_free,
            limits: { ...free, [limit]: !free[limit] },
          },
        },
        both,
        works
      )

      expect(cellsOf(turned, name)[0], name).toBe(free[limit] ? NO : "Yes")
    }

    const changed = comparePlans({
      ...plans,
      academy_free: {
        ...plans.academy_free,
        limits: {
          ...free,
          activeProjects: null,
          studentsInTeam: 6,
          pdfWithoutWatermark: true,
          paysClosingFee: false,
        },
      },
    })

    expect(cellsOf(changed, "Active projects")[0]).toBe("No limit")
    expect(cellsOf(changed, "Students in a team")[0]).toBe("Up to 6")
    expect(cellsOf(changed, "PDFs of your screens")[0]).toBe("Clean")
    expect(cellsOf(changed, "Closing fee, once per project")[0]).toBe(
      "Included"
    )
  })
})

describe("the comparison on /plans", () => {
  it("has every row of the three plans, in groups", () => {
    const { columns, rows } = publicComparison()

    expect(columns.map(({ name }) => name)).toEqual([
      "Academy Free",
      "Capstone Pro",
      "Studio AI",
    ])
    expect(
      rowGroups(rows).map(({ name, rows: held }) => [
        name,
        ...held.map((row) => row.name),
      ])
    ).toEqual([
      ["The plan", "For", "Price", "Closing fee, once per project"],
      [
        "Projects and team",
        "Active projects",
        "Students in a team",
        "Team overview",
      ],
      [
        "Your work",
        "Every phase, with your supervisor's approval",
        "Standards and methods lookup",
        "Download your data",
        "PDFs of your screens",
        "Import data",
        "Own standards library",
      ],
      [
        "Supervisors and clients",
        "Supervisor's account",
        "Several supervisors",
        "Meeting calendar",
        "Client portal",
      ],
      [
        "Help",
        "Completeness check",
        "Email builder",
        "AI helpers",
        "AI suggestions from minutes",
      ],
    ])
    expect(cellsOf(publicComparison(), "AI helpers")).toEqual([NO, NO, "Yes"])
  })

  // The public page lists both without a mark, so nobody may pay before they work.
  it("sells Studio AI only once its AI rows work", () => {
    expect(
      !plansOnSale.studio_ai ||
        (whatWorks.aiHelpers && whatWorks.aiMinutesSuggestions)
    ).toBe(true)
  })

  it("shows the column that was chosen, and another one once that is gone", () => {
    const { columns } = publicComparison()

    expect(columnToShow(columns, "studio_ai", "capstone_pro")).toBe(2)
    expect(columnToShow(columns, undefined, "capstone_pro")).toBe(1)

    const fewer = columns.slice(0, 2)

    expect(columnToShow(fewer, "studio_ai", "capstone_pro")).toBe(1)
    expect(columnToShow(fewer, "studio_ai", "studio_ai")).toBe(0)
  })
})

describe("the length of a pass", () => {
  it("starts on 32 weeks, which saves 12.5% for both plans", () => {
    expect(longPassSaving()).toEqual({ percent: 12.5, isForAll: true })
    expect(firstLength()).toBe(32)
  })

  it("follows the prices", () => {
    const uneven = { ...planPrices, studio_ai: { 16: 800, 32: 1200 } }
    const dearer = { ...planPrices, studio_ai: { 16: 800, 32: 1600 } }

    expect(longPassSaving(uneven)).toEqual({ percent: 25, isForAll: false })
    expect(longPassSaving(dearer)).toBeUndefined()
    expect(firstLength(dearer)).toBe(16)
  })
})

describe("the three plans in short", () => {
  const linesOf = (cells: ReturnType<typeof planCells>, key: string) =>
    cells.find((plan) => plan.key === key)!.lines

  it("have a price for each length, the one for 32 weeks first", () => {
    const textsOf = (key: string) =>
      planCells()
        .find((plan) => plan.key === key)!
        .prices.map(({ amount, time }) => `${amount} ${time}`)

    expect(new Set(textsOf("academy_free"))).toEqual(
      new Set(["Free until the last phase"])
    )
    expect(textsOf("capstone_pro")).toEqual([
      "GHS\u00a0700 for 32 weeks",
      "GHS\u00a0400 for 16 weeks",
    ])
    expect(textsOf("studio_ai")).toEqual([
      "GHS\u00a01,400 for 32 weeks",
      "GHS\u00a0800 for 16 weeks",
    ])
  })

  it("have at most five lines on the landing page and six on /plans", () => {
    for (const [isShort, most] of [
      [true, 5],
      [false, 6],
    ] as const) {
      for (const { name, lines } of planCells({ isShort })) {
        expect(lines.length, name).toBeGreaterThan(0)
        expect(lines.length, name).toBeLessThanOrEqual(most)
      }
    }

    expect(linesOf(planCells({ isShort: true }), "academy_free")).toContain(
      "A closing fee of GHS 200 for one project"
    )
  })

  it("say on /plans what comes before, and no line twice", () => {
    const cells = planCells()
    const lines = cells.flatMap((each) => each.lines)

    expect(cells.map(({ before }) => before)).toEqual([
      "Academy Free has",
      "Everything in Academy Free, and",
      "Everything in Capstone Pro, and",
    ])
    expect(new Set(lines).size).toBe(lines.length)
  })

  it("follow a limit that is changed", () => {
    const changed = planCells({
      isShort: true,
      shown: {
        ...plans,
        academy_free: {
          ...plans.academy_free,
          limits: {
            ...plans.academy_free.limits,
            activeProjects: 2,
            studentsInTeam: 6,
            pdfWithoutWatermark: true,
            paysClosingFee: false,
          },
        },
        studio_ai: {
          ...plans.studio_ai,
          limits: { ...plans.studio_ai.limits, aiHelpers: false },
        },
      },
    })

    expect(linesOf(changed, "academy_free")).toEqual([
      "2 active projects",
      "Up to 6 students",
      "Your supervisor's account is free",
      "PDFs without a watermark",
      "Closing fee included",
    ])
    expect(linesOf(planCells(), "studio_ai")).toContain("AI helpers")
    expect(linesOf(changed, "studio_ai")).not.toContain("AI helpers")
  })

  it("leave out a line that does not work", () => {
    expect(
      linesOf(
        planCells({ works: { ...whatWorks, screenPdf: false } }),
        "academy_free"
      )
    ).not.toContain("PDFs with a watermark")
  })
})

describe("the routes on the website", () => {
  it("have 7, 5, 6 and 8 phases, named as in the code", () => {
    const cells = routeCells()

    expect(cells.map(({ name }) => name)).toEqual([
      "Product design",
      "Improving a process",
      "New process line",
      "Research",
    ])
    expect(cells.map(({ phases }) => phases.length)).toEqual([7, 5, 6, 8])
    expect(cells.map(({ phases }) => phases)).toEqual(
      Object.values(routes).map(({ phases }) => phases.map(phaseTitle))
    )
    expect(cells.map(({ leavesOut }) => leavesOut)).toEqual(
      Object.values(routes).map(({ leavesOut }) => leavesOut)
    )
  })

  it("leave out one that is closed", () => {
    const tracksOf = (isOpen: boolean) =>
      routeCells({
        ...routes,
        "AC-PR-B": { ...routes["AC-PR-B"], isOpen },
      }).map(({ track }) => track)

    expect(tracksOf(false)).toEqual(["AC-PD", "AC-PR-A", "AC-RD"])
    expect(tracksOf(true)).toContain("AC-PR-B")
  })
})

describe("the closing fee", () => {
  it("is GHS 200, 320 and 150, shared by four students", () => {
    expect(
      closingFeeRows.map(({ isFor, fee, each }) => ({ isFor, fee, each }))
    ).toEqual([
      { isFor: "One project", fee: "GHS 200", each: "GHS 50" },
      {
        isFor: "Research with a linked design",
        fee: "GHS 320",
        each: "GHS 80",
      },
      {
        isFor: "A department that pays for at least 10 teams, each team",
        fee: "GHS 150",
        each: "GHS 37.50",
      },
    ])
  })

  it("says what it unlocks, how a team splits it and what a voucher does only once it can be paid", () => {
    const partsWith = (closingPayment: boolean) =>
      closingFeeParts({ ...whatWorks, closingPayment })

    expect(partsWith(false)).toEqual([])
    expect(partsWith(true).map(({ name }) => name)).toEqual([
      "What it unlocks",
      "Split it",
      "How to pay",
      "Department voucher",
    ])
    expect(partsWith(true)[3]!.says).toContain("at least 10 teams")
  })

  it("has two decimals only when needed", () => {
    expect(ghsText(shareOf(closingFees.project))).toBe("GHS 50")
    expect(ghsText(shareOf(150))).toBe("GHS 37.50")
  })

  it("has a comma for thousands", () => {
    expect(ghsText(3600)).toBe("GHS 3,600")
    expect(ghsText(1234567.5)).toBe("GHS 1,234,567.50")
  })
})

it("starts sign-up on Student or on Lecturer", () => {
  expect(START_HREF).toBe("/sign-up?as=student")
  expect(SUPERVISOR_HREF).toBe("/sign-up?as=lecturer")
})

it("hands in only what works", () => {
  const keysOf = (works: typeof whatWorks) =>
    handInShown(works).map(({ key }) => key)

  expect(keysOf(whatWorks)).toEqual(["thesis", "portfolio"])
  expect(keysOf({ ...whatWorks, portfolio: false })).toEqual(["thesis"])
})

it("tells search engines of all three plans", () => {
  for (const { name } of Object.values(plans)) {
    expect(plansDescription).toContain(name)
  }
})
