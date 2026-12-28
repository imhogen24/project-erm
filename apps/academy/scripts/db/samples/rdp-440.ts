import { createFakeTransport } from "@imhogen/engine/email"
import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { projectLimits } from "@/db/schema"
import type { SigningRole } from "@/lib/phase-signers"
import { changeLimit } from "@/server/limits/change-limit"

import { handInPhases } from "../hand-in-phases"
import {
  atKnust,
  mensahBonsu,
  type SeedPerson,
} from "../seed-data"
import {
  factoryLayoutRecords,
  sampleTargetThroughput,
} from "../seed-factory-layout"
import { capacityRecords, mappingRecords } from "../seed-process-phases"
import { fillScreens } from "../seed-screens"
import type { IdOf } from "../seed-supervisors"
import type { Sample } from "./sample"

// A team that decides where everything on its line stands, the sample of workbook 03F.
// Its P1 has the answers of IGA-2026-015 and its P2 those of the sheet 03B, both
// submitted and approved.

const yayraDzokoto: SeedPerson = {
  name: "Yayra Dzokoto",
  email: "plant.lead@university.example",
  details: atKnust("student", "+233 27 440 4400"),
}

const requestId = "IGA-2026-440"

const workspace = "Flour Line Layout Team 2026"

const signers: SigningRole[] = ["PL", "DE", "AN"]

// Hands in P1 and P2 and has them approved, then fills in P6 with nobody signed.
async function reachFactoryLayout(
  database: Database,
  idOf: IdOf
): Promise<void> {
  const reached = await handInPhases(database, idOf, {
    requestId,
    serviceTrack: "AC-PR-A",
    leader: yayraDzokoto,
    supervisor: mensahBonsu,
    phases: [
      {
        workbook: "03A",
        roles: signers,
        records: mappingRecords(yayraDzokoto),
        submitted: 9,
        approved: 7,
      },
      {
        workbook: "03B",
        roles: signers,
        records: capacityRecords(yayraDzokoto),
        submitted: 4,
        approved: 2,
      },
    ],
  })

  if (reached) {
    const { projectId, tickOnce } = reached

    await fillScreens(
      database,
      { projectId, requestId, records: factoryLayoutRecords(yayraDzokoto) },
      idOf
    )
    await tickOnce("03F", ["REL-01", "REL-02", "REL-03", "REL-04"])

    // Only once, so a limit somebody changed since stays.
    const [set] = await database
      .select({ limit: projectLimits.limit })
      .from(projectLimits)
      .where(
        and(
          eq(projectLimits.projectId, projectId),
          eq(projectLimits.limit, sampleTargetThroughput.limit)
        )
      )

    if (!set) {
      await changeLimit({
        ctx: {
          database,
          actor: await idOf(mensahBonsu.email),
          transport: createFakeTransport(),
        },
        input: { projectId, ...sampleTargetThroughput },
      })
    }
  }
}

export const arrangedLine: Sample = {
  people: [yayraDzokoto],
  workspaces: [
    {
      name: workspace,
      plan: "academy_free",
      owner: yayraDzokoto,
      members: [],
    },
  ],
  project: {
    requestId,
    name: "Cassava Flour Line with a New Layout",
    serviceTrack: "AC-PR-A",
    workspace,
    team: [{ person: yayraDzokoto, role: "PL" }],
    leaderAlso: ["DE", "AN", "CA", "TE"],
    details: {
      problemStatement:
        "A cassava flour line near Techiman carries its roots, wet cake and flour much further than it must, and raw roots pass the bagging area. Decide where every area and machine should stand, so that less is carried and nothing dirty crosses a clean area.",
      academicLevel: "final_year_capstone",
      defenceDate: "2027-04-26",
      durationWeeks: 16,
      output: "existing_process",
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
    calendarDaysAgo: 11,
    askedDaysAgo: 12,
  },
  more: reachFactoryLayout,
  previews: [
    {
      screen: "Space & Hygiene SLP (RDP-440)",
      loginAs: yayraDzokoto.email,
      path: `/projects/<the id of ${requestId}, from its tile>/tools/03F-P6.1`,
      expect:
        'P6.1 Space & Hygiene SLP, first under Layout and simulation. ZN-01 to ZN-06, all Pass; Zone totals 181 m², 87 m², 268 m², 1.4 m and "6 of 6". SLP-01 to SLP-07, all Clean; Pair totals 2 and 0. A clearance of 1.1 for ZN-03 shows Too narrow in a red row at once. Yes under Cross-Traffic? of SLP-05 shows Cross-traffic. A new pair of ZN-02 and ZN-01 says "SLP-01 already has these two zones." under To Zone, and ZN-02 twice "Pick another zone." Access of -1 says "Enter 0 or more." Export PDF has both tables with their worked-out cells. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "Layout Trade-Off (RDP-440)",
      loginAs: yayraDzokoto.email,
      path: `/projects/<the id of ${requestId}>/tools/03F-P6.2`,
      expect:
        'P6.2 Layout Trade-Off, second under Layout and simulation. Layout A Linear, Layout B U-Cell Zoned and Layout C Compact L-Flow; MOV-01 to MOV-05, all shortest in Layout B, MOV-05 going Outside with "-" under To Zone; Move totals 3,110 kg/hr, 26,005, 13,910, 18,085 and "Layout B: U-Cell Zoned". CRT-01 to CRT-05; Criteria totals 100%, 3.18, 4.685, 3.965 and "Layout B: U-Cell Zoned"; then the drawing. Dist A of MOV-01 at 4.5 shows "Layout A, Layout B". A weight of 25 for CRT-01 shows "-" as the winning layout and "The weights total 95%. They must total 100%." A score of 5.5 says "Enter a score from 1 to 5, with at most one decimal." With ZN-03 removed on P6.1, MOV-02 and MOV-03 say "ZN-03 is not one of the options" after a reload. Export PDF has the drawing. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "DES Calibration & Sim (RDP-441)",
      loginAs: yayraDzokoto.email,
      path: `/projects/<the id of ${requestId}>/tools/03F-P6.3`,
      expect:
        'P6.3 DES Calibration & Sim, third under Layout and simulation. CAL-01 to CAL-04 with Approved Figure 533.33, 48, "-" and 271.5, errors of 1.40%, 1.67%, 2.38% and 2.39%, all Pass; Calibration totals 2.39% and "4 of 4". SCN-01 to SCN-04 with gains of 0.00%, 27.95%, 42.69% and 22.64%, a target of 1,000, and No, Yes, Yes, Yes; under it the chart with four bars and the line Target, SCN-01 below it; Scenario totals "3 of 4" and "SCN-03, 1,210 kg/hr". DES Simulated of CAL-04 at 250 shows 7.92% and Recalibrate in a red row at once, and "-" under Gain vs Base and Meets Target? of every scenario. The baseline of CAL-03 emptied shows "-", never 0%. DES Simulated of -1 says "Enter 0 or more." Removing a scenario asks first, then "Add at least 4 rows." Export PDF has the chart. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "The checks of Layout and simulation (RDP-440)",
      loginAs: yayraDzokoto.email,
      path: `/projects/<the id of ${requestId}>/phases/03F`,
      expect:
        'P6 Layout and simulation, Open, PG-6, with three screens and Nothing missing. CHK-01 "6 of 6, 268 m²", CHK-02 "0 with cross-traffic, 7 pairs", CHK-03 "5 of 5, lowest Layout B" and CHK-04 "Layout B: U-Cell Zoned, 4.685", CHK-05 "4 of 4, largest error 2.39%" and CHK-06 "3 of 4 meet 1,000 kg/hr, best 1,210", all Passed; REL-01 to REL-04 on Yes, and nobody signed. With SLP-05 removed CHK-02 says "Only 6 of 7 pairs. Not rated: ZN-01 with ZN-05." With 250 as DES Simulated of CAL-04, CHK-05 says "More than 5% off: CAL-04 (7.92%). Calibrate the model again." and CHK-06 "Calibrate the model first." As the sample is, Yayra signs three times and submits, and the supervisor approves, which opens P7. Reset the database afterwards.',
    },
    {
      screen: "Layout and simulation, as the supervisor (RDP-440)",
      loginAs: mensahBonsu.email,
      path: `/projects/<the id of ${requestId}>/tools/03F-P6.1`,
      expect:
        'All three screens as text, with nothing to type in but a comment, which a row of each table takes, such as ZN-03, SLP-05, Layout B, MOV-05, CRT-02, CAL-03 and SCN-02. On Limits, Minimum maintenance clearance is 1.2 m, used in "CHK-01 Every zone has room for maintenance", and takes 0.5 to 5. At 1.5, ZN-03 is Too narrow. Set it back to 1.2. Simulation error limit takes 0.1 to 5, not 6; at 2, CAL-03 and CAL-04 say Recalibrate. Target throughput is 1,000 kg/hr; at 1,100 only SCN-03 meets it. Set both back. As student.lead@university.example the address says Page not found.',
    },
  ],
}
