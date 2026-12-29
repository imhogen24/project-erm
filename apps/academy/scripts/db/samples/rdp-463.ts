import {
  DESIGN_BRIEF,
  ENV_REG_REQS,
  LIFE_PHASE_REQS,
  MASTER_SPEC,
  SYSTEM_REQS,
} from "@/lib/tool-id"

import { atKnust, firstPhase, mensahBonsu, type SeedPerson } from "../seed-data"
import type { Sample } from "./sample"

// One student on Capstone Pro, whose filled-in specifications take the two files in
// rdp-463-files, and who has a screen nobody has started.

const selinaOfori: SeedPerson = {
  name: "Selina Ofori",
  email: "import.lead@university.example",
  details: atKnust("student", "+233 27 463 4630"),
}

const requestId = "IGA-2026-463"

const workspace = "Cassava Import Team 2026"

// The specifications pick their sources from the three lists of requirements.
const filledIn: readonly string[] = [
  DESIGN_BRIEF,
  LIFE_PHASE_REQS,
  SYSTEM_REQS,
  ENV_REG_REQS,
  MASTER_SPEC,
]

const files = "apps/academy/scripts/db/samples/rdp-463-files"

export const importedPeeler: Sample = {
  people: [selinaOfori],
  workspaces: [
    { name: workspace, plan: "capstone_pro", owner: selinaOfori, members: [] },
  ],
  project: {
    requestId,
    name: "Cassava Peeler with Imported Specs",
    serviceTrack: "AC-PD",
    workspace,
    team: [{ person: selinaOfori, role: "PL" }],
    leaderAlso: ["DE", "AN", "CA", "TE"],
    details: {
      problemStatement:
        "Processors peel cassava by hand at 25 kg per hour and lose a quarter of the flesh. Design a peeler whose specifications the team keeps in a script and loads into Academy.",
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
    calendarDaysAgo: 3,
    askedDaysAgo: 4,
  },
  screens: [
    {
      requestId,
      records: firstPhase(selinaOfori, selinaOfori).filter(({ toolId }) =>
        filledIn.includes(toolId)
      ),
    },
  ],
  previews: [
    {
      screen: "Import data (RDP-463)",
      loginAs: selinaOfori.email,
      path: "/projects",
      expect: `Open Cassava Peeler with Imported Specs, then P1.6 Master Design Spec. Import data is before Export PDF. It takes the files in ${files}. good-specs.json lists "Changes, 3": DS-001 with 180 and "Was: 150", DS-018 removed and the new row DS-022; closed without saving, nothing has changed. Save changes shows the new answers at once, and typing in another cell keeps them. wrong-specs.json lists "Master design specification, DS-002, F/S/W" under To correct, with Save changes off. Export data loaded back says "Nothing would change." A file of P1.1, a picture renamed to .json and a file over 1 MB each say what is wrong. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.`,
    },
    {
      screen: "Import data on a screen nobody started (RDP-463)",
      loginAs: selinaOfori.email,
      path: "/projects",
      expect:
        "Open Cassava Peeler with Imported Specs, then P1.2 Life Phase Analysis. It has Import data and no Export PDF. A data file of P1.2 from this project starts the screen.",
    },
    {
      screen: "No Import data for a supervisor (RDP-463)",
      loginAs: mensahBonsu.email,
      path: "/projects",
      expect:
        "Cassava Peeler with Imported Specs. Its screens have Export PDF and Export data, and no Import data. As student.lead@university.example, whose workspace is on Academy Free, no screen has it either.",
    },
  ],
}
