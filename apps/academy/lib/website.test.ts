import { describe, expect, it } from "vitest"

import { plans } from "@/db/plans"
import { closingFees, ghsText, shareOf } from "@/lib/closing-fee"
import type { Comparison } from "@/lib/comparison"
import { phaseTitle, routes } from "@/lib/project-routes"
import {
  closingFeeRows,
  comingSoon,
  comparePlans,
  planCells,
  routeCells,
  SUPERVISOR_HREF,
  START_HREF,
} from "@/lib/website"

const cellsOf = ({ rows }: Comparison, name: string) => {
  const row = rows.find((each) => each.name === name)

  if (!row) {
    throw new Error(`No row ${name}`)
  }

  return row.cells
}

describe("the plans on the website", () => {
  const free = plans.academy_free.limits
  const pro = plans.capstone_pro.limits
  const studio = plans.studio_ai.limits

  it("shows every row of the table", () => {
    const { columns, rows } = comparePlans()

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
      ["Several supervisors", "-", "Yes", "Yes"],
      ["Import data", "-", "Yes", "Yes"],
      ["Completeness check", "-", "Yes", "Yes"],
      ["Meeting calendar", "-", "Yes", "Yes"],
      ["Email builder", "-", "Yes", "Yes"],
      ["AI helpers", "-", "-", "Yes"],
      ["AI suggestions from minutes", "-", "-", "Yes"],
      ["Own standards library", "-", "-", "Yes"],
      ["Team overview", "-", "-", "Yes"],
      ["Client portal", "-", "-", "Yes"],
    ])
  })

  it("marks the plans that are not on sale, and each row that is not built yet", () => {
    const { columns, rows } = comparePlans()

    expect(columns.map(({ isComing }) => isComing)).toEqual([false, true, true])
    expect(
      rows.filter(({ isComing }) => isComing).map(({ name }) => name)
    ).toEqual([
      "AI helpers",
      "AI suggestions from minutes",
    ])
    expect(rows.find(({ name }) => name === "Client portal")).toEqual({
      name: "Client portal",
      isComing: false,
      cells: ["-", "-", "Yes"],
    })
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

    for (const [name, limit] of Object.entries(switches)) {
      expect(cellsOf(comparePlans(), name), name).toEqual(
        [free, pro, studio].map((limits) => (limits[limit] ? "Yes" : "-"))
      )

      const turned = comparePlans({
        ...plans,
        academy_free: {
          ...plans.academy_free,
          limits: { ...free, [limit]: !free[limit] },
        },
      })

      expect(cellsOf(turned, name)[0], name).toBe(free[limit] ? "-" : "Yes")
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

describe("the short plans", () => {
  const linesOf = (cells: ReturnType<typeof planCells>, key: string) =>
    cells.find((plan) => plan.key === key)!.lines.map(({ text }) => text)

  it("have at most five lines, and Academy Free names the closing fee", () => {
    const cells = planCells()

    for (const { name, lines } of cells) {
      expect(lines.length, name).toBeGreaterThan(0)
      expect(lines.length, name).toBeLessThanOrEqual(5)
    }

    expect(linesOf(cells, "academy_free")).toEqual([
      "1 active project",
      "Up to 4 students",
      "Your supervisor's account is free",
      "PDFs with a watermark",
      "A closing fee of GHS 200 for one project",
    ])
    expect(linesOf(cells, "capstone_pro")).toContain("Closing fee included")
  })

  it("follow a limit that is changed", () => {
    const changed = planCells({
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

  it("mark a plan that is not sold as a whole, and else each line that is not built", () => {
    const [free, pro, studio] = planCells(plans, {
      capstone_pro: false,
      studio_ai: true,
    })

    expect(free!.isComing).toBe(false)
    expect(pro!.isComing).toBe(true)
    expect(pro!.lines.some(({ isComing }) => isComing)).toBe(false)
    expect(studio!.isComing).toBe(false)
    expect(
      studio!.lines.find(({ text }) => text === "AI helpers")!.isComing
    ).toBe(comingSoon.aiHelpers)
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

  it("lose the mark once the data opens them", () => {
    const isComing = (isOpen: boolean) =>
      routeCells({
        ...routes,
        "AC-PR-B": { ...routes["AC-PR-B"], isOpen },
      }).find(({ track }) => track === "AC-PR-B")!.isComing

    expect(isComing(false)).toBe(true)
    expect(isComing(true)).toBe(false)
  })
})

describe("the closing fee", () => {
  it("is GHS 200, 320 and 150, shared by four students", () => {
    expect(closingFeeRows).toEqual([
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
