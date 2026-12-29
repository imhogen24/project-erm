import { DESIGN_BASIS, RESEARCH_VAULT } from "@/lib/tool-id"
import { AUDITS } from "@/workbooks/04H/parity-tables"

import { closedResearch } from "../closed-research"
import { beforePlan } from "../reach-experiments"
import {
  atKnust,
  mensahBonsu,
  type SeedPerson,
  type SeedProject,
} from "../seed-data"
import type { Sample } from "./sample"

// Research that is finished, with GHS 320 paid, and the new line its leader started from
// it. A product design waits to be started.

export const finishedLead: SeedPerson = {
  name: "Esi Quansah",
  email: "research.finished@university.example",
  details: atKnust("student", "+233 24 459 4590"),
}

export const FINISHED_RESEARCH = "IGA-2026-459"

const WORKSPACE = "Finished Dryer Research Team 2026"

const closed = closedResearch({
  requestId: FINISHED_RESEARCH,
  by: finishedLead,
})

const project: SeedProject = {
  requestId: FINISHED_RESEARCH,
  name: "Flash Dryer Research, Finished",
  serviceTrack: "AC-RD",
  workspace: WORKSPACE,
  team: [{ person: finishedLead, role: "PL" }],
  leaderAlso: ["DE", "AN", "TE"],
  details: {
    problemStatement:
      "Open sun drying of cassava mash takes days and gives a flour nobody can rely on. Find out whether solar heat and a biomass gasifier together dry it to 12% moisture within seconds, on a rig that runs through a cloudy hour.",
    academicLevel: "final_year_capstone",
    defenceDate: "2027-05-28",
    durationWeeks: 20,
    output: "research",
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
  calendarDaysAgo: beforePlan(25),
  askedDaysAgo: beforePlan(26),
}

const linkedPage = `/projects/<the id of ${FINISHED_RESEARCH}, from its tile>/linked`

export const finishedResearch: Sample = {
  people: [finishedLead],
  workspaces: [
    {
      name: WORKSPACE,
      plan: "academy_free",
      owner: finishedLead,
      members: [],
    },
  ],
  project,
  screens: closed.screens,
  reviews: closed.reviews,
  nextScreens: closed.nextScreens,
  more: async (database, idOf) => {
    // It reads the list of all samples, which this file is in.
    const { seedFinishedResearch } = await import("../seed-finished-research")

    await closed.reach(database, idOf)
    await seedFinishedResearch(database, idOf, {
      requestId: FINISHED_RESEARCH,
      leader: finishedLead,
      supervisor: mensahBonsu,
      audits: AUDITS.map(({ row }) => ({
        ...row,
        explanation:
          row.id === "QA-04"
            ? "GAP-F04 is about a large plant. It goes to the design that follows."
            : "",
      })),
    })
  },
  previews: [
    {
      screen: "Linked projects of finished research (RDP-459)",
      loginAs: finishedLead.email,
      path: linkedPage,
      expect:
        'Above the table "One linked design is paid for." Results has HND-01 Sanitary Auger and Heat Exchanger, Product design, Waiting, and HND-02 Flash-Drying Line for 1,000 kg/hr, New process line, Started with its title as a link, its ID and its state. HND-03 is not there. Start of HND-01 is off, with "Academy Free allows 1 active project." above the table. Close the line early from its Overview: HND-02 waits again, and HND-01 starts a product design whose P1.1 has the background, P1.4 the open point and P1.7 the two targets. The bell has "2 results can start a linked project". As ops@imhogen.example the address says "Page not found". Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "What became of each handoff, on P8.3 (RDP-459)",
      loginAs: finishedLead.email,
      path: `/projects/<the id of ${FINISHED_RESEARCH}>/tools/${RESEARCH_VAULT}`,
      expect:
        'Locked. What should follow ends in Status: HND-01 "Ready to start", HND-02 "Started" with the ID of the line, in green, and HND-03 "No project". Done in the closing checklist is green too. Export PDF says the same. The same column of IGA-2026-457 says "After final approval" as research.closing@university.example.',
    },
    {
      screen: "A design basis that starts from research (RDP-459)",
      loginAs: finishedLead.email,
      path: `/projects/<the id of Flash-Drying Line for 1,000 kg/hr, from its tile>/tools/${DESIGN_BASIS}`,
      expect:
        'P3.1 Design Basis & BFD, never saved. PDB-01 to PDB-03 have 1000, 42 and 12, and the other three rows are empty. Other design parameters has Drying Air Temperature, 140 °C, and Specific Energy Consumption, 3.85 MJ/kg. Each filled row has "From IGA-2026-459, HND-02" under Basis / Standard and Pending under Lock Status. Dry solids says 580 kg/hr. What is changed is saved with the rest, and stays. Linked projects in the menu says what it was started from. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
  ],
}
