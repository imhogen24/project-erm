import { createFakeTransport } from "@imhogen/engine/email"
import { rolesOn } from "@imhogen/engine/permissions"

import type { Database } from "@/db"
import { PARITY_INDEX } from "@/lib/tool-id"
import { changeRoles } from "@/server/projects/change-people"

import { handInPhases } from "../hand-in-phases"
import { completeProductPhases, sampleParityValues } from "../peeler-answers"
import { atKnust, mensahBonsu, type SeedPerson } from "../seed-data"
import { fillScreens } from "../seed-screens"
import { sampleProject, type IdOf } from "../seed-supervisors"
import type { Sample } from "./sample"

// A product design project in its seventh phase (P7 Thesis and closing), whose first six
// phases hold complete approved answers with everything passed through the app's own
// steps. P7.1 Parity & TDP Index has 22 of 23 specifications settled (DS-021 still to
// explain) and 4 of 5 cross-phase audits on Pass (QA-05 still Pending).

export const CLOSING_PROJECT = "IGA-2026-445"

export const closingLead: SeedPerson = {
  name: "Efua Mensima",
  email: "closing.lead@university.example",
  details: atKnust("student", "+233 24 445 4450"),
}

export const closingMember: SeedPerson = {
  name: "Yaw Darko",
  email: "closing.member@university.example",
  details: atKnust("student", "+233 24 445 4451"),
}

async function reachClosing(database: Database, idOf: IdOf): Promise<void> {
  const project = await sampleProject(database, CLOSING_PROJECT)

  if (project?.status !== "active") {
    return
  }

  const leaderId = await idOf(closingLead.email)
  const memberId = await idOf(closingMember.email)
  const held = await rolesOn(database, memberId, project.id)

  if (!held.includes("TE")) {
    await changeRoles({
      ctx: { database, actor: leaderId, transport: createFakeTransport() },
      input: { projectId: project.id, personId: memberId, roles: ["CA", "TE"] },
    })
  }

  const reached = await handInPhases(database, idOf, {
    requestId: CLOSING_PROJECT,
    serviceTrack: "AC-PD",
    leader: closingLead,
    team: [closingMember],
    supervisor: mensahBonsu,
    phases: completeProductPhases(closingLead),
  })

  if (!reached) {
    return
  }

  await fillScreens(
    database,
    {
      projectId: reached.projectId,
      requestId: CLOSING_PROJECT,
      records: [
        {
          by: closingLead,
          toolId: PARITY_INDEX,
          values: sampleParityValues({ all: false }),
        },
      ],
    },
    idOf
  )
}

export const closingSample: Sample = {
  people: [closingLead, closingMember],
  workspaces: [
    {
      name: "Peeler Closing Team 2026",
      plan: "academy_free",
      owner: closingLead,
      members: [closingMember],
    },
  ],
  project: {
    requestId: CLOSING_PROJECT,
    name: "Cassava Peeler Ready to Close",
    serviceTrack: "AC-PD",
    workspace: "Peeler Closing Team 2026",
    team: [
      { person: closingLead, role: "PL" },
      { person: closingMember, role: "CA" },
    ],
    leaderAlso: ["DE", "AN"],
    details: {
      problemStatement:
        "Small cassava mills peel roots by hand and grate them on unguarded drums. Deliver a tested, guarded peeler and grater with a verified technical data package ready for thesis close-out.",
      academicLevel: "final_year_capstone",
      defenceDate: "2027-04-26",
      durationWeeks: 16,
      output: "machine",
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
    calendarDaysAgo: 32,
    askedDaysAgo: 33,
  },
  more: reachClosing,
  previews: [
    {
      screen: "Parity & TDP Index (RDP-445)",
      loginAs: closingLead.email,
      path: `/projects/<the id of ${CLOSING_PROJECT}, from its tile>/tools/${PARITY_INDEX}`,
      expect:
        'In the menu under Thesis and closing, Parity & TDP Index stands before the folder Chapters. Deliverables index shows P1 to P6 all on version 1 and Verified. Specifications has 23 rows (DS-001 shows "TST-02 Pass" and Shown; DS-021 says To explain; Settled 22 of 23, Not met 0). Cross-phase audit has QA-01 to QA-04 on Pass (QA-02 names ORG-08 and MM-4) and QA-05 on Pending ("Check the seal of ECO-P6-01 against Rev B."); Totals say Phases verified 6 of 6, Audits passed 4 of 5, Broken links 0, Parity "Not verified yet" in red. Writing a text on DS-021 turns it to Explained at once and G-7.2 passes on /phases/02G; removing MM-4 from QA-02 turns QA-02 to Pending with the MM-4 message; setting QA-05 to Pass with DS-021 explained makes Parity say "100% parity verified" and G-7.1, G-7.2 and G-7.3 pass. As supervisor.cl3@university.example there is nothing to type in, and each row of the audit takes a comment. As ops@imhogen.example the address says "Page not found". Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "Parity checks on the last phase page (RDP-445)",
      loginAs: closingLead.email,
      path: `/projects/<the id of ${CLOSING_PROJECT}>/phases/02G`,
      expect:
        'G-7.1 Passed ("6 of 6"), G-7.2 Failed ("22 of 23", "To explain: DS-021."), G-7.3 Failed ("4 of 5", "Not passed: QA-05."), followed by T-1 and T-2. Parity & TDP Index shows 1 wrong answer.',
    },
  ],
}
