import type { JsonObject } from "@/db/schema"
import { PASS, PENDING } from "@/lib/phase-audit"
import { RESEARCH_PARITY, RESEARCH_VAULT } from "@/lib/tool-id"
import { AUDITS, type AuditId } from "@/workbooks/04H/parity-tables"

import { closedResearch } from "../closed-research"
import { beforePlan } from "../reach-experiments"
import {
  atKnust,
  mensahBonsu,
  type SeedPerson,
  type SeedProject,
} from "../seed-data"
import { seedResearchClosing } from "../seed-research-closing"
import { fillScreens } from "../seed-screens"
import type { Sample } from "./sample"

// Two research projects in their last phase, the samples of 04H. The rig of the first
// passed, and its team is close to the final approval. The tests of the second disproved its idea, so its supervisor opened only the
// thesis and P7 is skipped.

export const closingLead: SeedPerson = {
  name: "Akua Boateng",
  email: "research.closing@university.example",
  details: atKnust("student", "+233 24 457 4570"),
}

export const closingMember: SeedPerson = {
  name: "Kojo Mensah",
  email: "research.member@university.example",
  details: atKnust("student", "+233 24 457 4571"),
}

export const disprovedLead: SeedPerson = {
  name: "Yaa Asantewaa",
  email: "research.disproved@university.example",
  details: atKnust("student", "+233 24 457 4572"),
}

export const CLOSING_PROJECT = "IGA-2026-457"

export const DISPROVED_PROJECT = "IGA-2026-457-2"

const CLOSING_WORKSPACE = "Dryer Research Closing Team 2026"

const DISPROVED_WORKSPACE = "Disproved Dryer Team 2026"

export const DISPROVED_REASON =
  "The refuted hypothesis is the core of the idea. Write it up."

const explained = new Map<AuditId, string>([
  [
    "QA-04",
    "GAP-F04 is about a large plant. It goes to the design that follows.",
  ],
])

// QA-05 waits, the others are on Pass.
export const sampleResearchParity: JsonObject = {
  audits: AUDITS.map(({ row }) => ({
    ...row,
    check: row.id === "QA-05" ? PENDING : PASS,
    explanation: explained.get(row.id) ?? "",
  })),
}

const shared = {
  serviceTrack: "AC-RD",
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
  calendarDaysAgo: beforePlan(25),
  askedDaysAgo: beforePlan(26),
} satisfies Partial<SeedProject>

const closing = closedResearch({
  requestId: CLOSING_PROJECT,
  by: closingLead,
  team: [closingMember],
})

const disproved = closedResearch({
  requestId: DISPROVED_PROJECT,
  by: disprovedLead,
  disproved: { reason: DISPROVED_REASON },
})

const closingScreen = `/projects/<the id of ${CLOSING_PROJECT}, from its tile>/tools/${RESEARCH_PARITY}`

const vaultScreen = `/projects/<the id of ${CLOSING_PROJECT}, from its tile>/tools/${RESEARCH_VAULT}`

export const closingResearch: Sample = {
  people: [closingLead, closingMember, disprovedLead],
  workspaces: [
    {
      name: CLOSING_WORKSPACE,
      plan: "academy_free",
      owner: closingLead,
      members: [closingMember],
    },
    {
      name: DISPROVED_WORKSPACE,
      plan: "academy_free",
      owner: disprovedLead,
      members: [],
    },
  ],
  project: {
    ...shared,
    requestId: CLOSING_PROJECT,
    name: "Flash Dryer Research Ready to Close",
    workspace: CLOSING_WORKSPACE,
    team: [
      { person: closingLead, role: "PL" },
      { person: closingMember, role: "TE" },
    ],
    leaderAlso: ["DE", "AN"],
    details: {
      problemStatement:
        "A hybrid of solar heat and a biomass gasifier dried cassava mash to 12% moisture in tests and on a small rig. Show that the questions, the literature, the tests and the rig agree with each other before the thesis is handed over.",
      academicLevel: "final_year_capstone",
      defenceDate: "2027-05-28",
      durationWeeks: 20,
      output: "research",
    },
  },
  alsoProject: [
    {
      ...shared,
      requestId: DISPROVED_PROJECT,
      name: "Flash Dryer Research with a Disproved Idea",
      workspace: DISPROVED_WORKSPACE,
      team: [{ person: disprovedLead, role: "PL" }],
      leaderAlso: ["DE", "AN", "TE"],
      details: {
        problemStatement:
          "A hybrid of solar heat and a biomass gasifier looked feasible for drying cassava mash, but one of the test runs at 150°C left the flour too wet. Write up what the tests showed and why the idea does not hold.",
        academicLevel: "final_year_capstone",
        defenceDate: "2027-05-28",
        durationWeeks: 20,
        output: "research",
      },
    },
  ],
  screens: [...(closing.screens ?? []), ...(disproved.screens ?? [])],
  reviews: [...(closing.reviews ?? []), ...(disproved.reviews ?? [])],
  nextScreens: [
    ...(closing.nextScreens ?? []),
    ...(disproved.nextScreens ?? []),
  ],
  more: async (database, idOf) => {
    const projectId = await closing.reach(database, idOf)

    if (projectId) {
      await fillScreens(
        database,
        {
          projectId,
          requestId: CLOSING_PROJECT,
          records: [
            {
              by: closingLead,
              toolId: RESEARCH_PARITY,
              values: sampleResearchParity,
            },
          ],
        },
        idOf
      )
      await seedResearchClosing(database, idOf, {
        projectId,
        requestId: CLOSING_PROJECT,
        leader: closingLead,
        supervisor: mensahBonsu,
      })
    }

    await disproved.reach(database, idOf)
  },
  previews: [
    {
      screen: "Parity & R&D Index (RDP-457)",
      loginAs: closingLead.email,
      path: closingScreen,
      expect:
        'P8.1 Parity & R&D Index, under Thesis and closing before the folder Chapters. Phase index: P1 to P7 version 1 and Verified, Why skipped "-". Cross-phase audit: all five needed, Broken links None in each, QA-01 to QA-04 on Pass and QA-05 on Pending. QA-04 has the open point "No rig criterion names: GAP-F04." Totals: 7 of 7, 0, 4 of 5, 0 and Parity "Not verified yet" in red. Without GAP-F04 in its explanation QA-04 turns to Pending and says "Say something about each open point by its ID: GAP-F04." QA-05 on Pass makes Parity "100% parity verified" in green. Fail with no text says "Say what must be done." Export PDF has both tables. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "The checks of the last phase of research (RDP-457)",
      loginAs: closingLead.email,
      path: `/projects/<the id of ${CLOSING_PROJECT}>/phases/04H`,
      expect:
        'P8 Thesis and closing, Open. G-8.1 Passed ("7 of 7"), G-8.2 Failed ("4 of 5", "Not passed: QA-05."), G-8.3 Failed ("2 of 3", "Not confirmed: ACK-03."), G-8.4 Passed ("7 of 7"), T-1 Failed (CH-07 to CH-10) and T-2 Failed (FB-03). The release list has REL-01 to REL-04, all on Not checked. Sign-off says what PL, DE, and TE or AN sign for. Once QA-05 passes, so does G-8.2.',
    },
    {
      screen: "Vault, Hours & Handoff (RDP-458)",
      loginAs: closingLead.email,
      path: vaultScreen,
      expect:
        'P8.3 Vault, Hours & Handoff, after P8.1 in the menu. Closing checklist: ARC-04 Optional, ARC-05 Done in green, the others "At final approval". Limits of this research: ACK-01 and ACK-02 on Yes, ACK-03 on Pending with "SOL-01: GHS 245,000". Hours: P2 "+1.5" and "+10.7%", P3 "-1" and "-6.3%"; Estimated hours 125, Actual hours 128.5, Variance "+3.5 h" and "+2.8%". Without the actual hours of P6, ARC-05 says Open in red. What should follow has HND-01 to HND-03, whose Status says "After final approval" twice and "No project". Under it For offers only HND-01 in the targets and only HND-02 in the design basis. Without the two targets HND-01 says "Add a target for this design below." A second Raw Feed Rate says "This parameter is there already." Export PDF has every table. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "The research thesis with its limits and the rig (RDP-458)",
      loginAs: closingLead.email,
      path: `/projects/<the id of ${CLOSING_PROJECT}>/thesis`,
      expect:
        'Ten chapters: CH-01 to CH-06 Approved, CH-07 to CH-10 waiting for the review. Defence feedback has FB-01 and FB-02 closed, and FB-03 with an answer. The title sheet of Export PDF has "Limits of this research" with three lines, and two pictures side by side, "Research" and "Rig as built". Another picture in Photo of the rig on CH-01 takes its approval back.',
    },
    {
      screen: "Vault, Hours & Handoff with a skipped phase (RDP-458)",
      loginAs: disprovedLead.email,
      path: `/projects/<the id of ${DISPROVED_PROJECT}, from its tile>/tools/${RESEARCH_VAULT}`,
      expect:
        'Nothing is filled in. The hours of P7 say Not needed, with "-" and nothing to type in. The other six rows can be answered. The three tables of what should follow say "Nothing here yet".',
    },
    {
      screen: "Vault, Hours & Handoff, as the supervisor (RDP-458)",
      loginAs: mensahBonsu.email,
      path: vaultScreen,
      expect:
        'All of it as text, with nothing to type in but a comment, which each row of the limits, the hours and the three tables under them takes. As ops@imhogen.example the address says "Page not found".',
    },
    {
      screen: "Parity & R&D Index with a skipped phase (RDP-457)",
      loginAs: disprovedLead.email,
      path: `/projects/<the id of ${DISPROVED_PROJECT}, from its tile>/tools/${RESEARCH_PARITY}`,
      expect:
        'P6 says "Verified, thesis only". P7 says Skipped, version "-", with "P6: Tests disprove the idea. The refuted hypothesis is the core of the idea. Write it up." QA-04 says Not needed under Needed? and QA result, with "-" in place of a list and a text box. The other four can be answered. With them on Pass, Phases verified says "6 of 6", Phases skipped 1, Audits passed "4 of 4" and Parity "100% parity verified". Export PDF has "-" in the same cells. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "The page of a skipped phase, with why (RDP-457)",
      loginAs: disprovedLead.email,
      path: `/projects/<the id of ${DISPROVED_PROJECT}>/phases/04G`,
      expect:
        'The box Skipped has Result "Tests disprove the idea", Found in "P6 Experiments", a link, Why with the supervisor\'s reason, and Decided with the day and "by Dr. K. Mensah-Bonsu".',
    },
    {
      screen: "Parity & R&D Index, as the supervisor (RDP-457)",
      loginAs: mensahBonsu.email,
      path: closingScreen,
      expect:
        'All of it as text, with nothing to type in but a comment, which each row of the audit takes, such as QA-04. As ops@imhogen.example the address says "Page not found".',
    },
  ],
}
