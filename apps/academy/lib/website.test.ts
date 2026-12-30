import { describe, expect, it } from "vitest"

import { plans } from "@/db/plans"
import { closingFees, ghsText, shareOf } from "@/lib/closing-fee"
import type { Comparison } from "@/lib/comparison"
import { plansOnSale } from "@/lib/plan-prices"
import { phaseTitle, routes } from "@/lib/project-routes"
import {
  closingFeeLines,
  closingFeeRows,
  comparePlans,
  freeCells,
  handInShown,
  planCells,
  plansDescriptionOf,
  plansShown,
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

  it("shows every row that works, with both paid plans on sale", () => {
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
      ["Several supervisors", "-", "Yes", "Yes"],
      ["Import data", "-", "Yes", "Yes"],
      ["Completeness check", "-", "Yes", "Yes"],
      ["Meeting calendar", "-", "Yes", "Yes"],
      ["Email builder", "-", "Yes", "Yes"],
      ["Own standards library", "-", "-", "Yes"],
      ["Team overview", "-", "-", "Yes"],
      ["Client portal", "-", "-", "Yes"],
    ])
  })

  it("leaves out a plan that is not on sale, and a row that no plan shown has", () => {
    const namesOf = ({ columns }: Comparison) => columns.map(({ name }) => name)

    expect(plansShown).toEqual(plansOnSale)
    expect(namesOf(comparePlans(plans, none))).toEqual(["Academy Free"])
    expect(namesOf(comparePlans(plans, pro))).toEqual([
      "Academy Free",
      "Capstone Pro",
    ])

    const rowsWithPro = comparePlans(plans, pro).rows.map(({ name }) => name)

    expect(rowsWithPro).toContain("Email builder")

    for (const { name, cells } of comparePlans(plans, pro).rows) {
      expect(new Set(cells), name).not.toEqual(new Set(["-"]))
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
        [free, ...paid].map((limits) => (limits[limit] ? "Yes" : "-"))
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
    cells.find((plan) => plan.key === key)!.lines

  it("are only those that can be had", () => {
    const namesOf = (paid: typeof none) =>
      planCells(plans, paid).map(({ name }) => name)

    expect(namesOf(none)).toEqual(["Academy Free"])
    expect(namesOf(pro)).toEqual(["Academy Free", "Capstone Pro"])
    expect(namesOf(both)).toEqual(["Academy Free", "Capstone Pro", "Studio AI"])
  })

  it("have at most five lines, and Academy Free names the closing fee", () => {
    const cells = planCells(plans, both)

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
    const works = { ...whatWorks, aiHelpers: true }

    const changed = planCells(
      {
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
      both,
      works
    )

    expect(linesOf(changed, "academy_free")).toEqual([
      "2 active projects",
      "Up to 6 students",
      "Your supervisor's account is free",
      "PDFs without a watermark",
      "Closing fee included",
    ])
    expect(linesOf(planCells(plans, both, works), "studio_ai")).toContain(
      "AI helpers"
    )
    expect(linesOf(changed, "studio_ai")).not.toContain("AI helpers")
  })

  it("leave out a line that does not work", () => {
    expect(linesOf(planCells(plans, both), "studio_ai")).toEqual([
      "No limit on projects",
      "Own standards library",
      "Team overview",
      "Closing fee included",
    ])
    expect(
      linesOf(
        planCells(plans, both, { ...whatWorks, screenPdf: false }),
        "academy_free"
      )
    ).not.toContain("PDFs with a watermark")
  })
})

describe("what there is from the first day", () => {
  const free = plans.academy_free.limits

  it("follows the limits of Academy Free", () => {
    const wordsOf = (limits = free) =>
      freeCells(limits)
        .map(({ name, text }) => `${name}: ${text}`)
        .join(" ")

    expect(wordsOf()).toMatch(/1 active project: Up to 4 students/)
    expect(wordsOf()).toContain("a PDF with a watermark")
    expect(wordsOf({ ...free, activeProjects: 2, studentsInTeam: 6 })).toMatch(
      /2 active projects: Up to 6 students/
    )
    expect(wordsOf({ ...free, pdfWithoutWatermark: true })).not.toContain(
      "watermark"
    )
  })

  it("has nothing that does not work", () => {
    const keysOf = (works: typeof whatWorks) =>
      freeCells(free, works).map(({ key }) => key)

    expect(keysOf(whatWorks)).toEqual(["phases", "team", "standards", "data"])
    expect(
      keysOf({ ...whatWorks, everyPhase: false, dataDownload: false })
    ).toEqual(["team", "standards"])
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

  it("is divided between four, three and two students to the last pesewa", () => {
    const [project] = closingFeeRows

    expect(project!.splits.map(({ text }) => text)).toEqual([
      "4 students, GHS 50 each",
      "3 students, GHS 66.67 or GHS 66.66 each",
      "2 students, GHS 100 each",
    ])
    expect(project!.splits[1]!.shares).toEqual([
      "GHS 66.67",
      "GHS 66.67",
      "GHS 66.66",
    ])
  })

  it("says what it unlocks and how it is paid only once it can be paid", () => {
    const linesWith = (closingPayment: boolean) =>
      closingFeeLines({ ...whatWorks, closingPayment })

    expect(linesWith(false)).toEqual([])
    expect(linesWith(true)).toEqual([
      "It unlocks the final approval, the clean thesis and the portfolio page.",
      "Teams can split it. Pay with Mobile Money, a card or a department voucher.",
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

it("hands in only what works", () => {
  const keysOf = (works: typeof whatWorks) =>
    handInShown(works).map(({ key }) => key)

  expect(keysOf(whatWorks)).toEqual(["thesis", "portfolio"])
  expect(keysOf({ ...whatWorks, portfolio: false })).toEqual(["thesis"])
})

it("tells search engines of a paid plan only while it is on sale", () => {
  expect(plansDescriptionOf(none)).toBe(
    "Academy is free until the last phase. Then a team pays one closing fee of GHS 200 for its project."
  )
  expect(plansDescriptionOf(pro)).toMatch(/See what Capstone Pro adds\.$/)
  expect(plansDescriptionOf(both)).toMatch(
    /See what Capstone Pro and Studio AI add\.$/
  )
})
