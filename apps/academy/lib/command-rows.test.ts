import { describe, expect, it } from "vitest"

import { appLinks, projectLinks } from "@/lib/menu-links"
import { screenPdfPath } from "@/lib/project-paths"
import type { Standard } from "@/lib/standards"

import {
  commandGroupsOf,
  commandSourceOf,
  type CommandExtras,
  type ScreenHere,
} from "./command-rows"
import type { SupervisorLink } from "@/lib/supervisor-links"

const ID = "p-1"

const tool = (toolId: string, name: string, open = true) => ({
  toolId,
  name,
  open,
  access: true,
  state: "notStarted" as const,
})

const phase = (
  id: string,
  label: string,
  tools: ReturnType<typeof tool>[],
  more: { state?: "skipped"; shut?: string } = {}
) => ({
  id,
  label,
  title: label,
  state: "open" as const,
  tools,
  page: { href: `/projects/${ID}/phases/${id}`, label: "Checks and sign-off" },
  ...more,
})

const projects = [
  { id: ID, title: "Plantain Slicer", code: "IGA-2026-001" },
  { id: "p-2", title: "Cassava Peeler", code: "IGA-2026-006" },
  { id: "p-3", title: "Shea Roaster", code: "IGA-2026-009" },
  { id: "p-4", title: "Maize Sheller", code: "IGA-2026-011" },
].map((each) => ({
  ...each,
  state:
    each.id === "p-3"
      ? ("closed" as const)
      : each.id === "p-4"
        ? ("completed" as const)
        : ("ready" as const),
}))

const noLinks: SupervisorLink[] = []

const nobody = {
  home: "/w/1",
  workspaces: [{ workspace: { id: "1", name: "Capstone" } }],
  supervisorLinks: noLinks,
  isOnProject: true,
  inbox: 2,
  invitations: 0,
  reviews: { supervises: false, waiting: 0 },
}

const links = appLinks(nobody)

const inside = commandSourceOf({
  links,
  projects,
  inside: {
    project: { id: ID, serviceTrack: "AC-PD" },
    pages: projectLinks(ID, { hasLinked: false }),
    phases: {
      newest: "02B",
      workbooks: [
        phase("02A", "Brief and specifications", [
          tool("02A-P1.1", "Design Brief"),
          tool("02A-P1.6", "Master Design Spec"),
        ]),
        phase("02B", "Concepts", [
          tool("02B-P4.3", "Believe & Pugh"),
          tool("02B-P4.4", "Café Spec"),
        ]),
        phase("02C", "Embodiment", [tool("02C-P5.1", "Spec of Loads", false)]),
        phase("02D", "Detail", [tool("02D-P6.1", "Bill", false)], {
          state: "skipped",
          shut: "Skipped",
        }),
      ],
    },
  },
})

const outside = commandSourceOf({ links, projects })

const extras: CommandExtras = {
  minutes: [
    {
      id: "m-1",
      title: "Bearing Check",
      state: "draft",
      date: "2026-11-20",
    },
    { id: "m-2", title: " ", state: "finalized", date: null },
  ],
  records: [
    { toolId: "02A-P1.1", recordId: "r-11" },
    { toolId: "02A-P1.6", recordId: "r-16" },
    // Never sent, and never shown if it were.
    { toolId: "02C-P5.1", recordId: "r-51" },
  ],
}

const groups = (search: string, here?: ScreenHere, source = inside) =>
  commandGroupsOf(source, extras, search, here)

const found = (search: string, here?: ScreenHere, source = inside) =>
  Object.fromEntries(
    groups(search, here, source).map(({ heading, rows }) => [
      heading,
      rows.map(({ name, detail }) => [name, detail].filter(Boolean).join(", ")),
    ])
  )

const spec = {
  Screens: ["P1.6 Master Design Spec, Brief and specifications, Not started"],
  Downloads: [
    "Export PDF, P1.6 Master Design Spec",
    "Export data, P1.6 Master Design Spec",
  ],
}

describe("what a search finds", () => {
  it.each(["p1.6", "P16", "02a-p1.6", "spec master", "  MASTER   spec "])(
    "%s finds the screen and its two downloads",
    (search) => {
      expect(found(search)).toEqual(spec)
    }
  )

  it("finds one kind of download", () => {
    expect(found("pdf p1.1")).toEqual({
      Downloads: ["Export PDF, P1.1 Design Brief"],
    })
    expect(found("json p1.1")).toEqual({
      Downloads: ["Export data, P1.1 Design Brief"],
    })
    expect(found("download").Downloads).toHaveLength(6)
  })

  it("finds standards as the panel does", () => {
    expect(found("iso12100")).toEqual({
      "Standards and methods": [
        expect.stringMatching(/^ISO 12100, Safety of machinery/),
      ],
    })
    expect(found("pugh")).toMatchObject({
      Screens: ["P4.3 Believe & Pugh, Concepts, Not started"],
      "Standards and methods": [expect.stringContaining("Pugh")],
    })
  })

  it("finds the workspace's own standards first, each with the workspace's name", () => {
    const own: Standard = {
      key: "own-1",
      kind: "method",
      code: "ISO 12100",
      name: "Machine guards in our workshop",
      usedFor: "Guards on every machine we build",
      workspace: "Dryer Works",
    }

    const uncoded: Standard = {
      ...own,
      key: "own-2",
      code: undefined,
      name: "Moisture check",
    }

    const rowsFor = (search: string) =>
      commandGroupsOf(inside, extras, search, undefined, [own, uncoded]).find(
        ({ heading }) => heading === "Standards and methods"
      )?.rows

    expect(rowsFor("iso12100")).toMatchObject([
      {
        name: "ISO 12100",
        detail: "Machine guards in our workshop, Dryer Works",
        action: { kind: "standards", key: "own-1" },
      },
      { detail: expect.not.stringContaining("Dryer Works") },
    ])
    expect(rowsFor("moisture")).toMatchObject([
      {
        name: "Moisture check",
        detail: "Guards on every machine we build, Dryer Works",
      },
    ])
  })

  it("finds another project by its ID, whatever the accents, and nothing", () => {
    expect(found("2026-006")).toEqual({
      Projects: ["Cassava Peeler, IGA-2026-006"],
    })
    expect(found("2026-001")).toEqual({})
    expect(found("cafe").Screens).toEqual([
      "P4.4 Café Spec, Concepts, Not started",
    ])
    expect(found("zzzz")).toEqual({})
  })

  it("says that a project is over, and what minutes without a title are", () => {
    expect(found("shea").Projects).toEqual([
      "Shea Roaster, IGA-2026-009, Closed",
    ])
    expect(found("maize").Projects).toEqual([
      "Maize Sheller, IGA-2026-011, Finished",
    ])
    expect(found("bearing")).toEqual({
      "Meeting minutes": ["Bearing Check, Draft, 20 Nov 2026"],
      Downloads: ["Export PDF, Bearing Check, Draft, 20 Nov 2026"],
    })
    expect(found("no title")["Meeting minutes"]).toEqual([
      "No title, Finalized",
    ])
  })
})

describe("the order", () => {
  it("has the rows that start with the search first, and the shut screens last", () => {
    const { rows } = groups("spec").find(
      ({ heading }) => heading === "Screens"
    )!

    // P1.1 is found by the name of its phase.
    expect(rows.map(({ name, isOff }) => [name, Boolean(isOff)])).toEqual([
      ["P1.1 Design Brief", false],
      ["P1.6 Master Design Spec", false],
      ["P4.4 Café Spec", false],
      ["P5.1 Spec of Loads", true],
    ])
    expect(found("pe").Projects?.[0]).toBe("Cassava Peeler, IGA-2026-006")
    expect(found("open").Actions).toHaveLength(2)
    // A page that starts with the search is before one that only holds it.
    expect(found("li").Pages?.[0]).toBe("Limits")
  })

  it("says why a shut screen cannot be picked, and gives it no download", () => {
    expect(found("p5.1")).toEqual({
      Screens: ["P5.1 Spec of Loads, Embodiment, Not open yet"],
    })
    expect(found("p6.1")).toEqual({
      Screens: ["P6.1 Bill, Detail, Skipped"],
    })
  })

  it("keeps the groups in their order", () => {
    expect(
      groups("e", { toolId: "02A-P1.1" }).map(({ heading }) => heading)
    ).toEqual([
      "This screen",
      "Actions",
      "Screens",
      "Pages",
      "Projects",
      "Standards and methods",
      "Meeting minutes",
      "Downloads",
    ])
  })

  it("gives every row an ID of its own", () => {
    const ids = groups("e", { toolId: "02A-P1.1" }).flatMap(({ rows }) =>
      rows.map(({ id }) => id)
    )

    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe("before anything is typed", () => {
  it("is short inside a project", () => {
    const short = {
      Actions: ["Open meeting minutes", "Open standards and methods"],
      Screens: [
        "P4.3 Believe & Pugh, Concepts, Not started",
        "P4.4 Café Spec, Concepts, Not started",
      ],
      Pages: [
        "Overview",
        "Work",
        "Project form",
        "Team",
        "Calendar",
        "Limits",
        "Your projects",
        "Inbox",
      ],
    }

    expect(found("")).toEqual(short)
    expect(found("   ")).toEqual(short)
    // The pages of the phases come with a search.
    expect(found("sign-off p1").Pages).toEqual([
      "P1 Brief and specifications, Checks and sign-off, Open",
    ])
  })

  it("has the projects outside one, and nothing of a project", () => {
    expect(found("", undefined, outside)).toEqual({
      Actions: ["Open standards and methods"],
      Pages: ["Your projects", "Inbox"],
      Projects: [
        "Plantain Slicer, IGA-2026-001",
        "Cassava Peeler, IGA-2026-006",
        "Shea Roaster, IGA-2026-009, Closed",
        "Maize Sheller, IGA-2026-011, Finished",
      ],
    })
  })
})

it("gives a chapter as it stands in the thesis, and an earlier version as a screen", () => {
  const chapter = { projectId: ID, toolId: "02G-CH-04", recordId: "r-ch" }

  expect(screenPdfPath(chapter)).toBe(
    "/api/projects/p-1/thesis/pdf?chapter=CH-04"
  )
  expect(screenPdfPath({ ...chapter, version: 1 })).toBe(
    "/api/records/r-ch/pdf?version=1"
  )
})

describe("the screen that is open", () => {
  const rowsHere = (here: ScreenHere) =>
    groups("", here).find(({ heading }) => heading === "This screen")?.rows

  it("downloads as its page does, also in an earlier version", () => {
    expect(rowsHere({ toolId: "02A-P1.6" })).toMatchObject([
      { action: { href: "/api/records/r-16/pdf" } },
      { action: { href: "/api/records/r-16/data" } },
    ])
    expect(rowsHere({ toolId: "02A-P1.6", version: 1 })).toMatchObject([
      {
        detail: "P1.6 Master Design Spec, version 1",
        action: { href: "/api/records/r-16/pdf?version=1" },
      },
      { action: { href: "/api/records/r-16/data?version=1" } },
    ])
  })

  it("is always as it is now under Downloads", () => {
    expect(
      groups("pdf p1.6", { toolId: "02A-P1.6", version: 1 }).at(-1)
    ).toMatchObject({
      heading: "Downloads",
      rows: [{ action: { href: "/api/records/r-16/pdf" } }],
    })
  })

  it("has nothing to download before it has a record", () => {
    expect(rowsHere({ toolId: "02B-P4.3" })).toBeUndefined()
  })
})

describe("the links of the menus", () => {
  it("have Feedback for a student's or lecturer's account, and Received feedback for staff", () => {
    const received = {
      href: "/feedback/received",
      label: "Received feedback",
      count: 3,
    }

    const pagesOf = (change: Partial<Parameters<typeof appLinks>[0]>) =>
      found(
        "feedback",
        undefined,
        commandSourceOf({
          links: appLinks({ ...nobody, ...change }),
          projects: [],
        })
      ).Pages

    // Being set up is not enough: staff without an account are too.
    expect(pagesOf({ isSetUp: true })).toBeUndefined()
    expect(pagesOf({ givesFeedback: true })).toEqual(["Feedback"])
    expect(pagesOf({ imhogenLinks: [received] })).toEqual(["Received feedback"])
    // Plan stays the last in Work.
    expect(
      appLinks({ ...nobody, givesFeedback: true, openWorkspace: "1" }).work.map(
        ({ label }) => label
      )
    ).toEqual(["Your projects", "Feedback", "Plan"])
  })

  it("have the full name of a group as second part, unless it is its name", () => {
    const source = commandSourceOf({
      links: appLinks({
        ...nobody,
        supervisorLinks: [
          {
            href: "/groups/1",
            label: "Mechanical",
            title: "Mechanical, KNUST",
          },
          { href: "/groups/2", label: "MechEng", title: "MechEng" },
        ],
      }),
      projects: [],
    })

    expect(found("mech", undefined, source).Pages).toEqual([
      "Mechanical, Mechanical, KNUST",
      "MechEng",
    ])
  })

  const labels = (change: Partial<Parameters<typeof appLinks>[0]>) => {
    const { work, inbox, supervisors, workspaces } = appLinks({
      ...nobody,
      ...change,
    })

    return [
      ...work,
      ...(inbox ? [inbox] : []),
      ...supervisors,
      ...workspaces,
    ].map(({ label }) => label)
  }

  it("show under the conditions of the sidebar", () => {
    const waitingList = { href: "/supervisors", label: "Waiting list" }

    expect(labels({})).toEqual(["Your projects", "Inbox"])
    expect(
      labels({ invitations: 1, reviews: { supervises: true, waiting: 0 } })
    ).toEqual(["Your projects", "Phases to review", "Invitations", "Inbox"])
    // Last in Work, on a page of a workspace.
    expect(labels({ openWorkspace: "1", invitations: 1 })).toEqual([
      "Your projects",
      "Invitations",
      "Plan",
      "Inbox",
    ])
    // Just before Plan, once the workspace has the page.
    expect(labels({ openWorkspace: "1", hasLibrary: true })).toEqual([
      "Your projects",
      "Standards library",
      "Plan",
      "Inbox",
    ])
    expect(labels({ hasLibrary: true })).toEqual(["Your projects", "Inbox"])
    // Team overview stands before Standards library and Plan for an owner on a plan that includes it.
    expect(
      labels({
        openWorkspace: "1",
        hasTeamOverview: true,
        hasLibrary: true,
        invitations: 1,
      })
    ).toEqual([
      "Your projects",
      "Invitations",
      "Team overview",
      "Standards library",
      "Plan",
      "Inbox",
    ])

    const withOverview = commandSourceOf({
      links: appLinks({
        ...nobody,
        openWorkspace: "1",
        hasTeamOverview: true,
      }),
      projects: [],
    })

    expect(found("team overview", undefined, withOverview).Pages).toEqual([
      "Team overview",
    ])
    expect(
      labels({
        workspaces: [],
        isOnProject: false,
        supervisorLinks: [waitingList],
      })
    ).toEqual(["Waiting list"])
    expect(
      labels({
        workspaces: [
          ...nobody.workspaces,
          { workspace: { id: "2", name: "Dryers" } },
        ],
      })
    ).toEqual(["Your projects", "Inbox", "Capstone", "Dryers"])
    expect(projectLinks(ID, { hasLinked: true }).at(-1)?.label).toBe(
      "Linked projects"
    )
    expect(
      projectLinks(ID, { hasLinked: true, isFinished: true }).at(-1)?.label
    ).toBe("Portfolio")
    expect(
      projectLinks(ID, {
        hasLinked: true,
        hasClosingFee: true,
        isFinished: true,
      })
        .slice(-4)
        .map(({ label }) => label)
    ).toEqual(["Limits", "Linked projects", "Closing fee", "Portfolio"])
    // Only for whoever may open the page.
    expect(
      projectLinks(ID, { hasLinked: false }).map(({ key }) => key)
    ).not.toContain("emails")
    expect(
      projectLinks(ID, { hasLinked: false, hasEmails: true })
        .slice(-3)
        .map(({ label }) => label)
    ).toEqual(["Calendar", "Emails", "Limits"])
    expect(
      projectLinks(ID, {
        hasLinked: false,
        hasMeetings: true,
        hasEmails: true,
      })
        .slice(-4)
        .map(({ label }) => label)
    ).toEqual(["Calendar", "Meetings", "Emails", "Limits"])
  })
})
