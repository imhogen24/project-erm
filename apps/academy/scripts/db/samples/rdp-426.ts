import { createFakeTransport } from "@imhogen/engine/email"
import { eq } from "drizzle-orm"

import { projectLimits } from "@/db/schema"
import type { SigningRole } from "@/lib/phase-signers"
import { changeLimit } from "@/server/limits/change-limit"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

import { atKnust, mensahBonsu, type SeedPerson } from "../seed-data"
import { linePhaseRecords } from "../seed-energy-balance"
import {
  equipmentPhaseRecords,
  sampleSiteSupplyLimits,
} from "../seed-equipment"
import { seedReleasesAfter } from "../seed-next-releases"
import { sampleProject } from "../seed-supervisors"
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
  more: async (database, idOf) => {
    const project = await sampleProject(database, requestId)

    if (project?.status === "active") {
      const supervisorId = await idOf(mensahBonsu.email)

      if (
        await isConfirmedSupervisor(database, {
          projectId: project.id,
          personId: supervisorId,
        })
      ) {
        const existing = await database
          .select({ limit: projectLimits.limit })
          .from(projectLimits)
          .where(eq(projectLimits.projectId, project.id))

        for (const entry of sampleSiteSupplyLimits) {
          if (!existing.some((each) => each.limit === entry.limit)) {
            await changeLimit({
              ctx: {
                database,
                actor: supervisorId,
                transport: createFakeTransport(),
              },
              input: { projectId: project.id, ...entry },
            })
          }
        }
      }
    }

    await seedReleasesAfter(database, idOf, {
      requestId,
      releasedBy: akosuaBoateng,
    })
  },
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
      screen: "Site Utility Balance (RDP-427)",
      loginAs: akosuaBoateng.email,
      path: `/projects/<the id of ${requestId}>/tools/03D-P4.3`,
      expect:
        'P4.3 Site Utility Balance, third under Equipment and utilities: Plant Power Factor 0.85, EQ-01 to EQ-10 following P4.1, AUX-01 under Other consumers; Total demand Running (65.7, 56.04, 65.929, 4.3, 22, 310) and Peak (65.7, 64.446, 75.819, 4.945, 25.3, 356.5); Site capacity adequacy check Electrical Power 75.819 of 120 (44.181 spare, 63.2%, Within supply) and Process & CIP Water 4.945 of 6 (1.055 spare, 82.4%, Within supply). Water of EQ-01 at 3.5 shows 6.44 and Deficit in red at once; power factor 0.5 shows 128.892 and Deficit; power factor 1.2 says "Enter a number from 0.5 to 1." and leaves "-" for the electrical power; load factor 1.5 says "Enter a number from 0 to 1." Export PDF includes both worked-out tables. Check light, dark, keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "Utility Infra & Civil (RDP-427)",
      loginAs: akosuaBoateng.email,
      path: `/projects/<the id of ${requestId}>/tools/03D-P4.4`,
      expect:
        'P4.4 Utility Infra & Civil, fourth under Equipment and utilities: INF-01 to INF-04 (Water tank 30 m³ vs 29.67, Generator 150 kVA vs 94.774, Compressor 30 Nm³/hr vs 25.3, Water filter 8 m³/hr vs 4.945, all Yes and Locked); CIV-01 to CIV-04 (all Confirmed); Totals Infrastructure locked 4 of 4 and Civil ties confirmed 4 of 4. Setting the tank to 29 shows No in red; splitting into two rows of 15 shows Yes on both. Choosing Other takes Sized Capacity away and shows "-" in Unit, Needed at Peak and Big Enough?. Export PDF includes both tables and totals. Check light, dark, keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "The checks and limits of Equipment and utilities (RDP-427)",
      loginAs: akosuaBoateng.email,
      path: `/projects/<the id of ${requestId}>/phases/03D`,
      expect:
        'P4 Equipment and utilities, Open, PG-4. Four screens with Nothing missing; CHK-01 to CHK-08 Passed (including CHK-04 "11 of 11 consumers, 56.04 kW running", CHK-05 "75.819 kVA" with "44.181 below the supply", CHK-06 "4.945 m³/hr" with "1.055 below the supply", CHK-07 "4 of 4 locked", CHK-08 "4 of 4 confirmed"); REL-01 to REL-04 on Checked, and nobody signed. Signing three times and submitting lets supervisor.cl3@university.example approve, which locks P4, opens P5 and lists EQ-02, EQ-05 and EQ-07 on Linked projects as Waiting. On Limits, the supervisor sees the five new limits (Site power supply 120 kVA, Site water supply 6 m³/hr, Peak startup factor 1.15, Water storage time 6 hours, Generator size factor 1.25), each with the checks that use it. Reset the database afterwards.',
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
