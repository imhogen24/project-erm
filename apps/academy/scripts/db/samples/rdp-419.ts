import type { SigningRole } from "@/lib/phase-signers"
import {
  INSTRUMENT_LOG,
  INVESTIGATION_PLAN,
  PROBLEM_FILTER,
  RESEARCH_AIMS,
  RESEARCH_BRIEF,
  SOURCE_LOG,
  STAKEHOLDER_CONTEXT,
} from "@/lib/tool-id"

import { atKnust, mensahBonsu, type SeedPerson } from "../seed-data"
import { sampleClarifications, sampleInquiry } from "../seed-inquiry"
import {
  sampleInstruments,
  samplePlan,
  sampleSources,
} from "../seed-investigation"
import { seedReleasesAfter } from "../seed-next-releases"
import { sampleContext, sampleProblems } from "../seed-problem"
import type { Sample } from "./sample"

// A research team in its second phase, the sample of workbook 04B. Its first phase has
// the answers of IGA-2026-018, submitted and approved.

const adwoaNyarko: SeedPerson = {
  name: "Adwoa Nyarko",
  email: "field.lead@university.example",
  details: atKnust("student", "+233 24 567 8901"),
}

const requestId = "IGA-2026-419"

const workspace = "Field Drying Team 2026"

const signers: SigningRole[] = ["PL", "DE", "AN"]

export const fieldStudy: Sample = {
  people: [adwoaNyarko],
  workspaces: [
    {
      name: workspace,
      plan: "academy_free",
      owner: adwoaNyarko,
      members: [],
    },
  ],
  project: {
    requestId,
    name: "Cassava Dryer Field Study",
    serviceTrack: "AC-RD",
    workspace,
    team: [{ person: adwoaNyarko, role: "PL" }],
    leaderAlso: ["DE", "AN", "TE"],
    details: {
      problemStatement:
        "Sun-dried cassava mash takes 36 to 48 hours and grows mould in the rainy season, and nobody has measured what sun and palm kernel shells can really give a dryer. Measure it on the campus rig and in the lab.",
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
    calendarDaysAgo: 5,
    askedDaysAgo: 6,
  },
  screens: [
    {
      requestId,
      records: [
        { by: adwoaNyarko, toolId: PROBLEM_FILTER, values: sampleProblems },
        {
          by: adwoaNyarko,
          toolId: STAKEHOLDER_CONTEXT,
          values: sampleContext,
          drawings: [{ field: "contextDiagram", picture: "research-context" }],
        },
        { by: adwoaNyarko, toolId: RESEARCH_AIMS, values: sampleInquiry },
        {
          by: adwoaNyarko,
          toolId: RESEARCH_BRIEF,
          values: sampleClarifications,
        },
      ],
    },
  ],
  reviews: [
    {
      requestId,
      limits: [],
      releasedBy: adwoaNyarko,
      submitted: {
        signatures: signers.map((role) => ({ by: adwoaNyarko, role })),
        by: adwoaNyarko,
        daysAgo: 4,
      },
      approved: { by: mensahBonsu, daysAgo: 2 },
    },
  ],
  nextScreens: [
    {
      requestId,
      records: [
        { by: adwoaNyarko, toolId: INVESTIGATION_PLAN, values: samplePlan },
        { by: adwoaNyarko, toolId: SOURCE_LOG, values: sampleSources },
        { by: adwoaNyarko, toolId: INSTRUMENT_LOG, values: sampleInstruments },
      ],
    },
  ],
  more: (database, idOf) =>
    seedReleasesAfter(database, idOf, { requestId, releasedBy: adwoaNyarko }),
  previews: [
    {
      screen: "Investigation Plan (RDP-419)",
      loginAs: adwoaNyarko.email,
      path: `/projects/<the id of ${requestId}, from its tile>/tools/04B-P2.1`,
      expect:
        'Field investigation in the menu holds Checks and sign-off, Investigation Plan, Source & Gap Log and Instrument & Cal Log. P2.1 has INV-01 to INV-05, all Traced, with Objectives traced 5 of 5, then PRT-01 to PRT-04, all Cleared, with Protocols cleared 4 of 4. Research Question / Gap lists RQ-01 to RQ-05 and GAP-01 to GAP-04 of the approved first phase, and Assigned Instrument INS-01 to INS-05 of P2.3. Plan Locked? of INV-03 on No shows Incomplete and 4 of 5 at once, and Safety Cleared? of PRT-02 on No shows Hold. Choosing Yes again where Yes is chosen keeps it. With four objectives left, "Add at least 5 rows." is under the table. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "Source & Gap Log (RDP-419)",
      loginAs: adwoaNyarko.email,
      path: `/projects/<the id of ${requestId}>/tools/04B-P2.2`,
      expect:
        "SRC-01 to SRC-05, SRC-04 Excluded and the others Accepted, with Sources verified 5 of 5, Accepted 4 and Excluded 1; then LIM-01 to LIM-04, all Resolved, with Limitations closed 4 of 4. Measured Fact on LIM-01 stands out from the other two evidence classes. LIM-04 on Open shows Open and 3 of 4 at once. A source with an empty cell has - as its Audit Status. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.",
    },
    {
      screen: "Instrument & Cal Log (RDP-419)",
      loginAs: adwoaNyarko.email,
      path: `/projects/<the id of ${requestId}>/tools/04B-P2.3`,
      expect:
        'Report Date 17 Dec 2026, then INS-01 to INS-05 with 272, 236, 103, 215 and 319 days left, all VALID — DEPLOY, Valid 5 and Expired 0. An interval of 60 for INS-03 shows 30 Nov 2026, -17 and EXPIRED — DO NOT DEPLOY in red at once; with a valid INS-06 added and picked under Recalibrated As of INS-03 it says REPLACED. An interval of 0 or 2.5 says "Enter a whole number of days above 0.", and a Last Cal Date after the report date "This is after the report date." After INS-02 is removed the others keep their IDs, and P2.1 says "INS-02 is not one of the options" twice. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "The checks of the field investigation (RDP-419)",
      loginAs: adwoaNyarko.email,
      path: `/projects/<the id of ${requestId}>/phases/04B`,
      expect:
        'P2 Field investigation, Open, RG-2. Three screens with Nothing missing; CHK-01 Passed with "5 of 5 objectives, 4 of 4 protocols", CHK-02 with "5 of 5 sources, 4 of 4 limitations" and CHK-03 with "5 valid, 0 expired"; REL-01 to REL-03 on Yes, and DE, TE and AN to sign, which nobody did. With INV-03 and PRT-02 on No, CHK-01 says "Not settled yet: INV-03, PRT-02."; with INS-03 expired, CHK-03 says "Calibration expired: INS-03. Recalibrate it, or remove it." The phase misses its last two screens, so it is not there in production.',
    },
    {
      screen: "The field investigation, as the supervisor (RDP-419)",
      loginAs: mensahBonsu.email,
      path: `/projects/<the id of ${requestId}>/limits`,
      expect:
        'Minimum calibrated instruments 4, At least, used in P2 Field investigation. On 6, CHK-03 says "Only 5 of 6 instruments are valid." and P2.3 says "Add at least 6 rows." Set it back to 4. The three screens read as text, with nothing to type in but a comment.',
    },
  ],
}
