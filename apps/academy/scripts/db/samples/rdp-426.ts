import type { SigningRole } from "@/lib/phase-signers"

import { atKnust, mensahBonsu, type SeedPerson } from "../seed-data"
import { linePhaseRecords } from "../seed-energy-balance"
import { equipmentPhaseRecords } from "../seed-equipment"
import { seedReleasesAfter } from "../seed-next-releases"
import type { Sample } from "./sample"

// A team that chooses the machines of a new line, the sample of workbook 03D. Its P3 has
// the answers of IGA-2026-414, submitted and approved.

const akosuaBoateng: SeedPerson = {
  name: "Akosua Boateng",
  email: "equipment.lead@university.example",
  details: atKnust("student", "+233 27 426 4260"),
}

const requestId = "IGA-2026-426"

const workspace = "Flour Line Equipment Team 2026"

const signers: SigningRole[] = ["PL", "DE", "AN"]

export const sizedLine: Sample = {
  people: [akosuaBoateng],
  workspaces: [
    {
      name: workspace,
      plan: "academy_free",
      owner: akosuaBoateng,
      members: [],
    },
  ],
  project: {
    requestId,
    name: "Cassava Flour Line with Sized Machines",
    serviceTrack: "AC-PR-B",
    workspace,
    team: [{ person: akosuaBoateng, role: "PL" }],
    leaderAlso: ["DE", "AN", "CA", "TE"],
    details: {
      problemStatement:
        "Farmers around Techiman lose fresh cassava roots within days of the harvest. The flow of a line that turns 1,000 kg of roots an hour into dry flour is settled. Choose its machines, and find out which of them nobody sells.",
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
    calendarDaysAgo: 5,
    askedDaysAgo: 6,
  },
  screens: [{ requestId, records: linePhaseRecords(akosuaBoateng) }],
  reviews: [
    {
      requestId,
      limits: [],
      releasedBy: akosuaBoateng,
      submitted: {
        signatures: signers.map((role) => ({ by: akosuaBoateng, role })),
        by: akosuaBoateng,
        daysAgo: 4,
      },
      approved: { by: mensahBonsu, daysAgo: 2 },
    },
  ],
  nextScreens: [{ requestId, records: equipmentPhaseRecords(akosuaBoateng) }],
  more: (database, idOf) =>
    seedReleasesAfter(database, idOf, {
      requestId,
      releasedBy: akosuaBoateng,
    }),
  previews: [
    {
      screen: "Equipment Schedule (RDP-426)",
      loginAs: akosuaBoateng.email,
      path: `/projects/<the id of ${requestId}, from its tile>/tools/03D-P4.1`,
      expect:
        'P4.1 Equipment Schedule, first under Equipment and utilities. Peak wet-season case says "1,150 kg/hr raw feed, 244.732 kg/hr of water to evaporate, 185.44 kW heat, 41.975 kW electricity". EQ-01 to EQ-10, with Needs one for EQ-02, EQ-05 and EQ-07; Unit operations with no machine None; Machines 10, Bought 7, Custom 3, Installed power 60.2 kW, Unit operations covered 5 of 5. Qty 2 for EQ-04 shows 4.4 and 62.4 kW at once; 1.5 says "Enter a whole number above 0.", and a power of -1 "Enter 0 or more." UOP-01 taken off EQ-01 is listed under the table, with 4 of 5. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "Equipment Datasheets (RDP-426)",
      loginAs: akosuaBoateng.email,
      path: `/projects/<the id of ${requestId}>/tools/03D-P4.2`,
      expect:
        'DSH-01 to DSH-06 for EQ-01, EQ-02, EQ-03, EQ-05, EQ-07 and EQ-10, all complete; Custom machines with no datasheet None; Datasheets 6, Complete 6 of 6, Custom machines covered 3 of 3; then the drawing. A supply of 400V says "Write voltage, phases and frequency, such as 400V / 3-Ph / 50Hz, or N/A.", and N/A for EQ-01 "This machine uses power. Write its supply." An operating mass of 300 for EQ-02 says "The operating mass includes the machine. Enter at least the dry mass." EQ-02 on two datasheets marks both. With EQ-04 on Custom in P4.1, it is listed here after a reload. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "The checks of Equipment and utilities (RDP-426)",
      loginAs: akosuaBoateng.email,
      path: `/projects/<the id of ${requestId}>/phases/03D`,
      expect:
        'P4 Equipment and utilities, Open, PG-4. Two screens with Nothing missing; CHK-01 Passed with "10 machines, 7 bought, 3 custom, 60.2 kW installed", CHK-02 with "5 of 5" and CHK-03 with "6 of 6 complete, 3 of 3 custom machines"; REL-01 and REL-02 on Yes, and nobody signed. The phase misses its last two screens, so it is not there in production.',
    },
    {
      screen: "Equipment and utilities, as the supervisor (RDP-426)",
      loginAs: mensahBonsu.email,
      path: `/projects/<the id of ${requestId}>/tools/03D-P4.1`,
      expect:
        "The same sheet as text, with nothing to type in but a comment, and no Add row, Remove or move button. As student.lead@university.example the address says Page not found.",
    },
  ],
}
