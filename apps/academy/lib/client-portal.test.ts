import { describe, expect, it } from "vitest"

import {
  clientPhaseOf,
  clientPhaseStateNames,
  clientProgress,
  type ClientPhaseState,
} from "./client-portal"
import { commandSourceOf } from "./command-rows"
import { appLinks } from "./menu-links"
import { INVITATIONS_PATH, PROJECTS_PATH, SHARED_PATH } from "./project-paths"

describe("clientPhaseOf", () => {
  it("shows Not approved yet for phases that have never been approved", () => {
    for (const state of ["not_open", "open", "in_review", "sent_back"] as const) {
      expect(clientPhaseOf({ state, isSkipped: false })).toEqual({
        state: "not_approved",
        version: null,
        approvedOn: null,
      })
    }
  })

  it("shows Approved with version and day for an ordinary approval", () => {
    expect(
      clientPhaseOf({
        state: "approved",
        isSkipped: false,
        approval: {
          version: 1,
          approvedOn: "2027-01-11",
          isThesisOnly: false,
        },
      })
    ).toEqual({
      state: "approved",
      version: 1,
      approvedOn: "2027-01-11",
    })
  })

  it("shows Approved, thesis only when the approval opened only the thesis", () => {
    expect(
      clientPhaseOf({
        state: "approved_thesis_only",
        isSkipped: false,
        approval: {
          version: 1,
          approvedOn: "2027-02-14",
          isThesisOnly: true,
        },
      })
    ).toEqual({
      state: "approved_thesis_only",
      version: 1,
      approvedOn: "2027-02-14",
    })
  })

  it("keeps version 1 and its day while the phase is open or in review for a change", () => {
    for (const state of ["open_for_change", "in_review", "sent_back"] as const) {
      expect(
        clientPhaseOf({
          state,
          isSkipped: false,
          approval: {
            version: 1,
            approvedOn: "2027-01-11",
            isThesisOnly: false,
          },
        })
      ).toEqual({
        state: "approved",
        version: 1,
        approvedOn: "2027-01-11",
      })
    }
  })

  it("shows version 2 and its day once approved again after a change", () => {
    expect(
      clientPhaseOf({
        state: "approved",
        isSkipped: false,
        approval: {
          version: 2,
          approvedOn: "2027-02-02",
          isThesisOnly: false,
        },
      })
    ).toEqual({
      state: "approved",
      version: 2,
      approvedOn: "2027-02-02",
    })
  })

  it("shows Skipped with no version or day when skipped and never approved", () => {
    expect(clientPhaseOf({ state: "skipped", isSkipped: true })).toEqual({
      state: "skipped",
      version: null,
      approvedOn: null,
    })
  })

  it("has the exact words for each of the four states", () => {
    expect(clientPhaseStateNames).toEqual({
      not_approved: "Not approved yet",
      approved: "Approved",
      approved_thesis_only: "Approved, thesis only",
      skipped: "Skipped",
    })
  })
})

describe("clientProgress", () => {
  const of = (states: ClientPhaseState[]) =>
    clientProgress(states.map((state) => ({ state })))

  it("counts approved phases out of all phases on Product design (7 phases)", () => {
    expect(
      of([
        "approved",
        "approved",
        "not_approved",
        "not_approved",
        "not_approved",
        "not_approved",
        "not_approved",
      ])
    ).toEqual({ approved: 2, total: 7, text: "2 of 7 phases approved" })
  })

  it("leaves skipped phases out of the total on Research (8 phases, 2 skipped)", () => {
    expect(
      of([
        "approved",
        "approved",
        "approved",
        "approved",
        "approved_thesis_only",
        "skipped",
        "skipped",
        "not_approved",
      ])
    ).toEqual({ approved: 5, total: 6, text: "5 of 6 phases approved" })
  })

  it("handles zero approved and all approved", () => {
    expect(
      of([
        "not_approved",
        "not_approved",
        "not_approved",
        "not_approved",
        "not_approved",
      ])
    ).toEqual({ approved: 0, total: 5, text: "0 of 5 phases approved" })

    expect(
      of([
        "approved",
        "approved",
        "approved",
        "approved",
        "approved",
        "approved",
        "approved",
      ])
    ).toEqual({ approved: 7, total: 7, text: "7 of 7 phases approved" })
  })
})

describe("client menu and command links", () => {
  const base = {
    home: PROJECTS_PATH,
    workspaces: [],
    supervisorLinks: [],
    financeLinks: [],
    isOnProject: false,
    inbox: 0,
    invitations: 0,
    reviews: { supervises: false, waiting: 0 },
  }

  it("omits Your projects and Inbox for someone who is only a client, and shows Shared with me", () => {
    const links = appLinks({ ...base, isShared: true, isSetUp: false })

    expect(links.work).toEqual([
      { key: "shared", href: SHARED_PATH, label: "Shared with me" },
    ])
    expect(links.inbox).toBeUndefined()

    const source = commandSourceOf({ links, projects: [] })

    expect(source.pages).toContainEqual({
      href: SHARED_PATH,
      label: "Shared with me",
    })
  })

  it("places Shared with me after Invitations", () => {
    const links = appLinks({
      ...base,
      invitations: 1,
      isShared: true,
      isSetUp: false,
    })

    expect(links.work.map(({ key, href }) => [key, href])).toEqual([
      ["invitations", INVITATIONS_PATH],
      ["shared", SHARED_PATH],
    ])
  })

  it("keeps Your projects and adds Shared with me for a lecturer who is also a client", () => {
    const links = appLinks({ ...base, isShared: true, isSetUp: true })

    expect(links.work.map(({ key }) => key)).toEqual(["projects", "shared"])
  })
})
