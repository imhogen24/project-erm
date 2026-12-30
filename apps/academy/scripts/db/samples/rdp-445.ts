import { createFakeTransport } from "@imhogen/engine/email"
import { rolesOn } from "@imhogen/engine/permissions"

import type { Database } from "@/db"
import { PARITY_INDEX, PORTFOLIO_LOCK, toolIdOf } from "@/lib/tool-id"
import { changeRoles } from "@/server/projects/change-people"

import { handInPhases } from "../hand-in-phases"
import { lockScreen } from "../lock-answers"
import { completeProductPhases, sampleParityValues } from "../peeler-answers"
import { atKnust, mensahBonsu, type SeedPerson } from "../seed-data"
import { fillScreens } from "../seed-screens"
import { sampleProject, type IdOf } from "../seed-supervisors"
import { seedThesisReview } from "../seed-thesis-review"
import { CHAPTER_IDS, shortChapters } from "../short-chapters"
import type { Sample } from "./sample"

// A product design project in its seventh phase (P7 Thesis and closing), whose first six
// phases hold complete approved answers with everything passed through the app's own
// steps. P7.1 Parity & TDP Index has 22 of 23 specifications settled (DS-021 still to
// explain) and 4 of 5 cross-phase audits on Pass (QA-05 still Pending). P7.3 is filled in,
// six of the ten chapters are approved, and two of the four points are closed.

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

// Working days before the seed. The sixth is approved before the thesis is reviewed.
const CLOSING_DAYS: Parameters<typeof completeProductPhases>[1] = {
  "02A": [30, 28],
  "02B": [25, 23],
  "02C": [20, 18],
  "02D": [16, 14],
  "02E": [12, 10],
  "02F": [9, 7],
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
    phases: completeProductPhases(closingLead, CLOSING_DAYS),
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
        lockScreen(closingLead, "cassava-peeler-defence"),
        ...shortChapters(
          closingLead,
          "A guarded cassava peeler and grater"
        ).map((chapter) =>
          chapter.toolId === toolIdOf("02G", "CH-01")
            ? {
                ...chapter,
                drawings: [
                  { field: "cover", picture: "general-assembly" },
                  { field: "secondPicture", picture: "prototype-build" },
                ],
              }
            : chapter
        ),
      ],
    },
    idOf
  )

  // Seeding never sends a real email.
  const as = async ({ email }: SeedPerson) => ({
    database,
    actor: await idOf(email),
    transport: createFakeTransport(),
  })

  await seedThesisReview(reached.projectId, {
    team: await as(closingLead),
    lecturer: await as(mensahBonsu),
    reviewed: CHAPTER_IDS.map((id, index) => ({
      toolId: toolIdOf("02G", id),
      handedOver: 4,
      ...(index < 6 && { approved: 3 }),
    })),
  })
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
        'In the menu under Thesis and closing, Parity & TDP Index and Portfolio & Vault Lock stand before the folder Chapters. Deliverables index shows P1 to P6 all on version 1 and Verified. Specifications has 23 rows (DS-001 shows "TST-02 Pass" and Shown; DS-021 says To explain; Settled 22 of 23, Not met 0). Cross-phase audit has QA-01 to QA-04 on Pass (QA-02 names ORG-08 and MM-4) and QA-05 on Pending ("Check the seal of ECO-P6-01 against Rev B."); Totals say Phases verified 6 of 6, Audits passed 4 of 5, Broken links 0, Parity "Not verified yet" in red. Writing a text on DS-021 turns it to Explained at once and G-7.2 passes on /phases/02G; removing MM-4 from QA-02 turns QA-02 to Pending with the MM-4 message; setting QA-05 to Pass with DS-021 explained makes Parity say "100% parity verified" and G-7.1, G-7.2 and G-7.3 pass. As supervisor.cl3@university.example there is nothing to type in, and each row of the audit takes a comment. As ops@imhogen.example the address says "Page not found". Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "Parity checks on the last phase page (RDP-445)",
      loginAs: closingLead.email,
      path: `/projects/<the id of ${CLOSING_PROJECT}>/phases/02G`,
      expect:
        'G-7.1 Passed ("6 of 6"), G-7.2 Failed ("22 of 23", "To explain: DS-021."), G-7.3 Failed ("4 of 5", "Not passed: QA-05."), G-7.4 Passed ("6 of 6"), T-1 Failed ("6 / 10 approved") and T-2 Failed ("Still open: FB-03 and FB-04."). Parity & TDP Index shows 1 wrong answer. The release list has REL-01 to REL-05, all Not checked, and Sign-off says what PL, DE or TE, and CA sign for, with nobody signed.',
    },
    {
      screen: "Portfolio & Vault Lock (RDP-446)",
      loginAs: closingLead.email,
      path: `/projects/<the id of ${CLOSING_PROJECT}, from its tile>/tools/${PORTFOLIO_LOCK}`,
      expect:
        'Closing checklist has ARC-01 Done, ARC-02 to ARC-04 At final approval and ARC-05 Optional. Defence slides opens a PDF of four pages. Hours and lessons learned has P1 to P6 with their variances (P4 "+3" and "+18.8%") and the plan (P5 "CATK4, with P4: 44 h"); Totals say 94, 100.5, "+6.5 h", "+6.9%" and "Within 15%". Actual Hrs of P6 set to 40 says "Over 15%: review the effort" at once and stops nothing; 0 says "Enter a number above 0."; empty makes G-7.4 say "Not complete: P6." Removing the slides turns ARC-03 to Open, in red. As supervisor.cl3@university.example it is text, and each row of the hours takes a comment. As ops@imhogen.example the address says "Page not found". Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "The photo of the prototype on the thesis cover (RDP-446)",
      loginAs: closingLead.email,
      path: `/projects/<the id of ${CLOSING_PROJECT}>/tools/02G-CH-01`,
      expect:
        'Cover picture, then Photo of the prototype as built, both filled in, on an approved chapter. Export PDF starts with a title sheet that has both side by side, as tall as each other, with "Product" and "Prototype as built" under them. Changing the photo makes the review say Changed since approved. Reset the database afterwards.',
    },
  ],
}
