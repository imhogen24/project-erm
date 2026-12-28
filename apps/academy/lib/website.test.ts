import { describe, expect, it } from "vitest"

import { plans } from "@/db/plans"
import { closingFees, ghsText, shareOf } from "@/lib/closing-fee"
import type { Comparison } from "@/lib/comparison"
import { phaseTitle, routes } from "@/lib/project-routes"
import {
  closingFeeRows,
  comparePlans,
  compareRoutes,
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
        "GHS 400 for 16 weeks, GHS 700 for 32 weeks",
        "GHS 800 for 16 weeks, GHS 1,400 for 32 weeks",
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
      "Every phase, with your supervisor's approval",
      "Import data",
      "Meeting calendar",
      "Email builder",
      "AI helpers",
      "AI suggestions from minutes",
      "Own standards library",
      "Team overview",
      "Client portal",
    ])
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

describe("the routes on the website", () => {
  it("have 7, 5, 6 and 8 phases, named as in the code", () => {
    const compared = compareRoutes()

    expect(compared.columns.map(({ name }) => name)).toEqual([
      "Product design",
      "Improving a process",
      "New process line",
      "Research",
    ])
    expect(cellsOf(compared, "Phases")).toEqual(["7", "5", "6", "8"])
    expect(cellsOf(compared, "The phases, in order")).toEqual(
      Object.values(routes).map(({ phases }) => phases.map(phaseTitle))
    )
    expect(cellsOf(compared, "Leaves out")).toEqual(
      Object.values(routes).map(({ leavesOut }) => leavesOut)
    )
  })

  it("lose the mark once the data opens them", () => {
    const isComing = (isOpen: boolean) =>
      compareRoutes({
        ...routes,
        "AC-PR-B": { ...routes["AC-PR-B"], isOpen },
      }).columns.find(({ key }) => key === "AC-PR-B")!.isComing

    expect(isComing(false)).toBe(true)
    expect(isComing(true)).toBe(false)
    expect(compareRoutes().columns.map((each) => each.isComing)).toEqual(
      Object.values(routes).map(({ isOpen }) => !isOpen)
    )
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
