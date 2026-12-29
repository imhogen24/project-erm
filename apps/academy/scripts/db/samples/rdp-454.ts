import type { SigningRole } from "@/lib/phase-signers"
import { SPACE_SLP } from "@/lib/tool-id"

import {
  atKnust,
  mensahBonsu,
  type SeedPerson,
  type SeedProject,
  type SeedReview,
  type SeedWorkspace,
} from "../seed-data"
import { linePhaseRecords } from "../seed-energy-balance"
import type { Sample } from "./sample"

// Two lines that each had their peeler, EQ-02, designed in a project of its own. The
// first machine has its final approval while the layout of its line is open. The second
// waits for it, and the layout of its line is approved.

export const peelerLead: SeedPerson = {
  name: "Adwoa Pokuaa",
  email: "peeler.back@university.example",
  details: atKnust("student", "+233 24 454 4540"),
}

export const layoutLead: SeedPerson = {
  name: "Kojo Baidoo",
  email: "layout.approved@university.example",
  details: atKnust("student", "+233 24 454 4541"),
}

export const OPEN_LINE = "IGA-2026-454"

export const APPROVED_LINE = "IGA-2026-454-2"

const signers: SigningRole[] = ["PL", "DE", "AN"]

const workspaceOf = (name: string, owner: SeedPerson): SeedWorkspace => ({
  name,
  // It has room for both projects, and owes no closing fee.
  plan: "capstone_pro",
  owner,
  members: [],
})

const lineOf = (
  line: Pick<SeedProject, "requestId" | "name" | "workspace"> & {
    leader: SeedPerson
    problemStatement: string
  }
): SeedProject => ({
  requestId: line.requestId,
  name: line.name,
  serviceTrack: "AC-PR-B",
  workspace: line.workspace,
  team: [{ person: line.leader, role: "PL" }],
  leaderAlso: ["DE", "AN", "CA", "TE"],
  details: {
    problemStatement: line.problemStatement,
    academicLevel: "final_year_capstone",
    defenceDate: "2027-04-26",
    durationWeeks: 16,
    output: "new_line",
  },
  teamKind: "university_course",
  group: "knustMechanical",
  supervisor: {
    name: mensahBonsu.name,
    email: mensahBonsu.email,
    phone: "+233 50 123 4567",
    title: "Senior Lecturer (Course PM)",
  },
  supervisorAccepted: mensahBonsu,
  proposedFrom: "2027-01-04",
  isAgreed: true,
  calendarDaysAgo: 50,
  askedDaysAgo: 51,
})

const firstPhaseOf = (requestId: string, leader: SeedPerson): SeedReview => ({
  requestId,
  limits: [],
  releasedBy: leader,
  submitted: {
    signatures: signers.map((role) => ({ by: leader, role })),
    by: leader,
    daysAgo: 48,
  },
  approved: { by: mensahBonsu, daysAgo: 46 },
})

const OPEN_WORKSPACE = "Finished Peeler Team 2026"

const APPROVED_WORKSPACE = "Approved Layout Team 2026"

const openAt = (requestId: string) => `/projects/<the id of ${requestId}>`

export const finishedPeelerLine: Sample = {
  people: [peelerLead, layoutLead],
  workspaces: [
    workspaceOf(OPEN_WORKSPACE, peelerLead),
    workspaceOf(APPROVED_WORKSPACE, layoutLead),
  ],
  project: lineOf({
    requestId: OPEN_LINE,
    name: "Cassava Flour Line with a Finished Peeler",
    workspace: OPEN_WORKSPACE,
    leader: peelerLead,
    problemStatement:
      "A cassava flour line near Kintampo needs a drum peeler that nobody sells. The peeler was designed, built and tested in a project of its own. Lay the line out around the machine as it was built, and not as it was first guessed.",
  }),
  alsoProject: [
    lineOf({
      requestId: APPROVED_LINE,
      name: "Cassava Flour Line with an Approved Layout",
      workspace: APPROVED_WORKSPACE,
      leader: layoutLead,
      problemStatement:
        "A cassava flour line near Atebubu was laid out while its drum peeler was still being designed. Check whether the finished machine changes the approved layout before the building work starts.",
    }),
  ],
  screens: [
    { requestId: OPEN_LINE, records: linePhaseRecords(peelerLead) },
    { requestId: APPROVED_LINE, records: linePhaseRecords(layoutLead) },
  ],
  reviews: [
    firstPhaseOf(OPEN_LINE, peelerLead),
    firstPhaseOf(APPROVED_LINE, layoutLead),
  ],
  more: async (database, idOf) => {
    // It reads the list of all samples, which this file is in.
    const { seedFinishedMachine } = await import("../seed-finished-machine")

    await seedFinishedMachine(database, idOf, {
      requestId: OPEN_LINE,
      leader: peelerLead,
      supervisor: mensahBonsu,
      isLayoutApproved: false,
      isMachineFinished: true,
    })
    await seedFinishedMachine(database, idOf, {
      requestId: APPROVED_LINE,
      leader: layoutLead,
      supervisor: mensahBonsu,
      isLayoutApproved: true,
      isMachineFinished: false,
    })
  },
  previews: [
    {
      screen: "Linked projects with a finished machine (RDP-454)",
      loginAs: peelerLead.email,
      path: `${openAt(OPEN_LINE)}/linked`,
      expect:
        'EQ-02 is Finished, with its project and the link "Size and parts list" under the status. The others have no such line. On Linked projects of the machine\'s own project, Started from ends with Sent back, "Size and parts list" and the day of its final approval.',
    },
    {
      screen: "Finished machine (RDP-454)",
      loginAs: peelerLead.email,
      path: `${openAt(OPEN_LINE)}/linked/EQ-02/finished`,
      expect:
        '"EQ-02 Abrasive Drum Peeler (Food-Grade)". Machine project has the project as a link, the day, "P3, Version 1 and P5, Version 1" and "Not placed yet". Size and mass: Length 1,800, 820 and -980; Width 1,000, 660 and -340; Height 1,350, 910 and -440; Dry mass 380, 57.6 and -322.4. Parts list has 18 rows from BOM-01 Base Frame Weldment, and Totals say 18, 57.6 kg and GHS 4,125. The address with EQ-05, and this one as ops@imhogen.example, say "Page not found". Check light, dark, the keyboard alone and 375px, where each row is a card.',
    },
    {
      screen: "Finished custom machines on Space & Hygiene SLP (RDP-454)",
      loginAs: peelerLead.email,
      path: `${openAt(OPEN_LINE)}/tools/${SPACE_SLP}`,
      expect:
        'The last table has one row, EQ-02, 820 x 660 x 910 and 57.6, with nothing chosen, no Add row and no Remove. Finished machine, ZN-02 and 1 show 0.54 under Floor Area at once, and 3 shows 1.62; 0 says "Enter a whole number above 0." Planned size takes "-" for the zone, the number and the area. Before that /phases/03F counts the screen as not complete; after it CHK-07 says "1 of 1", or "None" with Planned size. Equip Area of ZN-02 at 0.5 fails it: "ZN-02 is too small: its finished machines need 0.54 m²." Reset the database afterwards.',
    },
    {
      screen:
        "The final approval of a machine asks to change the layout (RDP-454)",
      loginAs: mensahBonsu.email,
      path: "/reviews",
      expect:
        'Give the machine of "Cassava Flour Line with an Approved Layout" its final approval: its project is the one named Abrasive Drum Peeler (Food-Grade) that waits. Change requests then has P6 of the line, with "EQ-02 Abrasive Drum Peeler (Food-Grade) is finished (…). It measures 820 x 660 x 910 mm and weighs 57.6 kg. Planned: 1,800 x 1,000 x 1,350 mm.", and the bell says "EQ-02 is finished: change P6 of Cassava Flour Line with an Approved Layout?" Approving the request opens P6 with the row of EQ-02; rejecting it leaves P6 as it is, and the page Finished machine says "Not in the layout". Reset the database afterwards.',
    },
    {
      screen: "The machine a team waits for (RDP-454)",
      loginAs: layoutLead.email,
      path: `${openAt(APPROVED_LINE)}/tools/${SPACE_SLP}`,
      expect:
        "The approved P6.1 as text, with no table Finished custom machines, as the peeler has no final approval yet. Neither has its Export PDF.",
    },
  ],
}
