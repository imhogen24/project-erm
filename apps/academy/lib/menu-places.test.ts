import { describe, expect, it } from "vitest"

import { appLinks, projectLinks } from "@/lib/menu-links"
import {
  appPlaces,
  isPage,
  MOST_TABS,
  projectPlaces,
  type MenuPlaces,
} from "@/lib/menu-places"

// The tabs in view and what stands under More, by their names.
const namesOf = ({ shown, more }: MenuPlaces) => ({
  shown: shown.map((place) => (isPage(place) ? place.label : place.opens)),
  more: more.map(({ name, places }) => [
    name,
    ...places.map(({ label }) => label),
  ]),
})

describe("the places of a project", () => {
  it("has the five of every day in view and the rest under More, in order", () => {
    const everything = projectLinks("1", {
      hasLinked: true,
      hasMeetings: true,
      hasClosingFee: true,
      hasEmails: true,
      isFinished: true,
    })

    expect(namesOf(projectPlaces(everything))).toEqual({
      shown: ["Overview", "Work", "Team", "Calendar", "minutes"],
      more: [
        [
          undefined,
          "Project form",
          "Meetings",
          "Emails",
          "Limits",
          "Linked projects",
          "Closing fee",
          "Portfolio",
        ],
      ],
    })
  })

  it("leaves out what a project does not have", () => {
    expect(
      namesOf(projectPlaces(projectLinks("1", { hasLinked: false }))).more
    ).toEqual([[undefined, "Project form", "Limits"]])
  })

  it("shows six tabs at most, More among them", () => {
    const { shown } = projectPlaces(projectLinks("1", { hasLinked: true }))

    expect(shown.length + 1).toBeLessThanOrEqual(MOST_TABS)
  })
})

const nobody = {
  home: "/w/1",
  workspaces: [{ workspace: { id: "1", name: "Capstone" } }],
  supervisorLinks: [],
  isOnProject: true,
  inbox: 0,
  invitations: 0,
  reviews: { supervises: false, waiting: 0 },
} satisfies Parameters<typeof appLinks>[0]

describe("the places outside a project", () => {
  it("are all in view while there are six or fewer", () => {
    const links = appLinks({
      ...nobody,
      openWorkspace: "1",
      hasLibrary: true,
      hasTeamOverview: true,
      invitations: 2,
      isShared: true,
    })

    expect(namesOf(appPlaces(links))).toEqual({
      shown: [
        "Your projects",
        "Invitations",
        "Shared with me",
        "Team overview",
        "Standards library",
        "Plan",
      ],
      more: [],
    })
  })

  it("have the rest under More in their groups, with what waits behind each", () => {
    const places = appPlaces(
      appLinks({
        ...nobody,
        openWorkspace: "1",
        hasLibrary: true,
        hasTeamOverview: true,
        reviews: { supervises: true, waiting: 3 },
        isShared: true,
        supervisorLinks: [
          { href: "/supervisors", label: "Waiting list", waiting: 4 },
          { href: "/supervisors/teams", label: "Teams", isTeams: true },
        ],
        financeLinks: [{ href: "/finance/vouchers", label: "Vouchers" }],
      })
    )

    expect(namesOf(places)).toEqual({
      shown: [
        "Your projects",
        "Phases to review",
        "Shared with me",
        "Team overview",
        "Standards library",
      ],
      more: [
        [undefined, "Plan"],
        ["Supervisors", "Waiting list", "Teams"],
        ["Finance", "Vouchers"],
      ],
    })
    expect(places.shown.length + 1).toBe(MOST_TABS)

    expect(places.more[1]!.places[0]!.waiting).toEqual({
      count: 4,
      one: "supervisor to confirm or replace",
      many: "supervisors to confirm or replace",
    })
  })
})
