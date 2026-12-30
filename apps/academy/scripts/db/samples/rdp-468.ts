import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { workspaces, workspaceStandards } from "@/db/schema"
import type { OwnStandardFields } from "@/lib/own-standards"

import { ama, atKnust, type SeedPerson, type SeedProject } from "../seed-data"
import { daysSince } from "../seed-product-phases"
import type { IdOf } from "../seed-supervisors"
import type { Sample } from "./sample"

export const LIBRARY_PROJECT = "IGA-2026-468"

export const LIBRARY_WORKSPACE = "Dryer Works Studio 2026"

const person = (
  name: string,
  email: string,
  persona: "student" | "lecturer",
  phone: string
): SeedPerson => ({
  name,
  email: `${email}@university.example`,
  details: atKnust(persona, phone),
})

export const owner = person(
  "Selorm Adzaku",
  "library.owner",
  "student",
  "+233 24 468 4681"
)

export const member = person(
  "Naa Lamptey",
  "library.member",
  "student",
  "+233 24 468 4682"
)

export const supervisor = person(
  "Dr. Kweku Amissah",
  "library.supervisor",
  "lecturer",
  "+233 50 468 4683"
)

const project: SeedProject = {
  requestId: LIBRARY_PROJECT,
  name: "Cassava Chip Dryer with Stacked Trays",
  serviceTrack: "AC-PD",
  workspace: LIBRARY_WORKSPACE,
  team: [
    { person: owner, role: "PL" },
    { person: member, role: "DE" },
  ],
  leaderAlso: ["AN", "CA"],
  details: {
    problemStatement:
      "Chips dried on the ground take four days and collect dust and stones. Design a cabinet dryer with stacked trays that one person loads and that dries a batch in one day.",
    academicLevel: "final_year_capstone",
    defenceDate: "2027-04-26",
    durationWeeks: 16,
    output: "machine",
  },
  teamKind: "university_course",
  group: "knustMechanical",
  supervisor: {
    name: supervisor.name,
    email: supervisor.email,
    phone: "+233 50 468 4683",
    title: "Lecturer, Food Machinery",
  },
  confirmedBy: ama,
  supervisorAccepted: supervisor,
  proposedFrom: "2027-01-04",
  isAgreed: true,
  calendarDaysAgo: daysSince("2026-12-17"),
  askedDaysAgo: daysSince("2026-12-15"),
}

// Every text is IMHOGEN's own words, never a passage of a published standard.
export const entries: OwnStandardFields[] = [
  {
    kind: "standard",
    code: "ISO 12100",
    name: "Machine guards in our workshop",
    usedFor: "Guards on every machine we build",
    text: "Cover each belt, chain and blade before the machine is switched on for the first time. A guard comes off only with a tool.\n\nPush a wooden rod of finger width at every opening. If it touches a moving part, close the opening or move the guard away.",
  },
  {
    kind: "standard",
    code: "WS-01",
    name: "Welds on food machines",
    usedFor: "Checking welds that touch food",
    text: "Grind every weld that touches food until it is smooth.\n\nLook at it under a lamp. Reject a weld with a hole or a crack.",
  },
  {
    kind: "method",
    code: "BT-02",
    name: "Drive tension check",
    usedFor: "Setting a new drive before the first run",
    text: "Press the belt halfway between the pulleys with one thumb, write down how far it gives, and tighten the motor plate until three presses in a row agree.",
  },
  {
    kind: "method",
    code: "",
    name: "Cassava moisture check",
    usedFor: "Deciding when chips are dry",
    text: "",
  },
]

const path = `/w/<the id of ${LIBRARY_WORKSPACE}, from the address of Your projects>/standards`

// An organisation on Studio AI that wrote standards and methods of its own.
export const ownStandardsSample: Sample = {
  people: [owner, member, supervisor],
  workspaces: [
    {
      name: LIBRARY_WORKSPACE,
      plan: "studio_ai",
      owner,
      members: [member],
    },
  ],
  project,
  // Once: what the owner changed or removed since then stays so.
  more: async (database: Database, idOf: IdOf) => {
    // Loaded only when it runs, as the steps need the whole app.
    const { addStandard } = await import("@/server/standards/change-standards")

    const actor = await idOf(owner.email)

    const [workspace] = await database
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(
        and(
          eq(workspaces.name, LIBRARY_WORKSPACE),
          eq(workspaces.createdBy, actor)
        )
      )

    const workspaceId = workspace!.id

    const [there] = await database
      .select({ id: workspaceStandards.id })
      .from(workspaceStandards)
      .where(eq(workspaceStandards.workspaceId, workspaceId))
      .limit(1)

    if (there) {
      return
    }

    for (const entry of entries) {
      await addStandard({
        ctx: { database, actor },
        input: { ...entry, workspaceId },
        now: new Date("2026-12-21T10:00:00Z"),
      })
    }
  },
  previews: [
    {
      screen: "Standards library, for the workspace's owner (RDP-468)",
      loginAs: owner.email,
      path,
      expect:
        'Standards library is just above Plan in the group Work of the menu. The box Standards and methods has four rows in this order: ISO 12100, WS-01, BT-02 and "-" for Cassava moisture check, each with Updated 21 Dec 2026 over Selorm Adzaku, a pencil and a bin. A name opens the panel on that entry, with From after Kind. Add entry asks for Kind, Code, Name, Used for and What it says; "ws 01" is refused under Code with the message that names WS-01. Closing the dialog with something typed asks first, and Stay keeps it. The bin asks "Remove WS-01 Welds on food machines?". Check light, dark, the keyboard alone and 375px, where the code stands under the name.',
    },
    {
      screen: "Standards library, for another member (RDP-468)",
      loginAs: member.email,
      path,
      expect:
        'The same table without Add entry, pencils and bins. As library.supervisor@university.example the address says "Page not found".',
    },
    {
      screen: "Own entries in Standards and methods (RDP-468)",
      loginAs: supervisor.email,
      path: "/projects/<the id of IGA-2026-468, from its tile>",
      expect:
        'Standards and methods says "35 entries" and has the box Dryer Works Studio 2026 above Standards. "iso12100" leaves 2, "ws01" leaves 1, Standards shows 19 and Methods 16. Cassava moisture check is marked Placeholder. Ctrl+K finds WS-01 with the workspace\'s name beside it. On Phases to review the panel has only the 31 entries of IMHOGEN.',
    },
  ],
}
