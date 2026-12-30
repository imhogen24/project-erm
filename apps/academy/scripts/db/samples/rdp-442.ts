import { beforePlan, reachExperiments, screensAs } from "../reach-experiments"
import { atKnust, mensahBonsu, type SeedPerson } from "../seed-data"
import { benchmarkSample } from "./rdp-433"
import type { Sample } from "./sample"

// A research team in its sixth phase, the sample of workbook 04F. Its first five phases
// have the answers of IGA-2026-435, submitted and approved. The supervisor approved its
// test plan, and its tests are done.

const abenaTetteh: SeedPerson = {
  name: "Abena Tetteh",
  email: "experiment.lead@university.example",
  details: atKnust("student", "+233 24 442 4420"),
}

const by = abenaTetteh

const requestId = "IGA-2026-442"

const workspace = "Dryer Experiment Team 2026"

const reviewers = ["PL", "DE", "AN"] as const

const FIRST = { submitted: beforePlan(23), approved: beforePlan(21) }

export const experimentSample: Sample = {
  people: [abenaTetteh],
  workspaces: [
    {
      name: workspace,
      plan: "academy_free",
      owner: abenaTetteh,
      members: [],
    },
  ],
  project: {
    requestId,
    name: "Cassava Flash Dryer Experiments",
    serviceTrack: "AC-RD",
    workspace,
    team: [{ person: abenaTetteh, role: "PL" }],
    leaderAlso: ["DE", "AN", "TE"],
    details: {
      problemStatement:
        "A hybrid of solar heat and a biomass gasifier looks feasible for drying cassava mash at 1,000 kg/hr, but nobody has measured whether it dries evenly to 12% moisture without cooking the starch. Test it on a pilot dryer before a prototype is built.",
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
  },
  screens: screensAs({ requestId, by }, benchmarkSample.screens),
  reviews: [
    {
      requestId,
      limits: [
        {
          by: mensahBonsu,
          limit: "capex_ceiling",
          value: "265000",
          reason: "The most the cooperative can finance.",
        },
      ],
      releasedBy: by,
      submitted: {
        signatures: reviewers.map((role) => ({ by, role })),
        by,
        daysAgo: FIRST.submitted,
      },
      approved: { by: mensahBonsu, daysAgo: FIRST.approved },
    },
  ],
  nextScreens: screensAs({ requestId, by }, benchmarkSample.nextScreens),
  more: (database, idOf) => reachExperiments(database, idOf, { requestId, by }),
  previews: [
    {
      screen: "Hypothesis & DOE Plan (RDP-442)",
      loginAs: abenaTetteh.email,
      path: `/projects/<the id of ${requestId}, from its tile>/tools/04F-P6.1`,
      expect:
        'Experiments at the left holds Checks and sign-off, Hypothesis & DOE Plan, Pre-Test & Uncertainty, Raw Test Data Log and Analysis & NCR Report. The box Test plan says "Approved", decided by Dr. K. Mensah-Bonsu on 16 Dec 2026. FAC-01 to FAC-03, VAR-01 to VAR-04, CAL-01 and CAL-02, EXP-01 to EXP-04 and RUN-01 to RUN-10 with Std Order 3, 7, 1, 5, 9, 2, 8, 4, 6 and 10, then the grid Factor levels and Planned runs 10, Total replicates 22, Factor combinations covered 8 of 8 and Center points 2. The feed rate of RUN-01 on 975 shows "Other (- 0 -)" at once, and on 900 "Use 800, 975 or 1150."; saved, the plan is "Changed after approval" and testing is on hold, and with 1150 back it is Approved again. RUN-03 removed is refused with "RUN-03 has test data. Keep it, and mark it Excluded on P6.3." Check light, dark, the keyboard alone and 375px, where each run is a card. Reset the database afterwards.',
    },
    {
      screen: "Pre-Test & Uncertainty (RDP-443)",
      loginAs: abenaTetteh.email,
      path: `/projects/<the id of ${requestId}>/tools/04F-P6.2`,
      expect:
        'PRE-01 to PRE-05, each Cleared, then Checks cleared 5 of 5, Test plan Approved and Testing "Cleared for testing". UNC-01 to UNC-05 with Rel. Unc 2.53, 1.85, 2.55, 2.53 and 3.24, each Pass, then Highest relative uncertainty 3.24% and Limit 3.5%. The drawing of the test rig opens large and again with Edit. Cleared? of PRE-03 on No shows Hold, 4 of 5 and "Hold test execution" at once. Checked On of PRE-02 on 30 Sep 2026 says "INS-03 was not calibrated on this day." Both numbers of a quantity on 0 say "One of the two must be more than 0." Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "Raw Test Data Log (RDP-443)",
      loginAs: abenaTetteh.email,
      path: `/projects/<the id of ${requestId}>/tools/04F-P6.3`,
      expect:
        '"Cleared for testing" at the top, RUN-01 to RUN-10 on Valid, Valid runs 10 of 10, then the grids Levels reached, Measurements and Worked-out responses, each ending in Average and Highest: temperature 140.12, final moisture 12.19, highest gelatinization 4.8, water evaporated 330.33 and specific energy 4.117. RUN-01 has 367.845 and 4.336, which change at once with its final moisture. An initial moisture of 43.1 says under Valid "Initial Wet Mash Moisture is 43.1. A valid run needs 41.5 to 42.5." With PRE-03 on No on P6.2 everything here is text, with Test Date still 16 Dec 2026 and Start Time 09:00 AM, and the top says "Hold test execution. Not cleared: PRE-03." Check light, dark, the keyboard alone and 375px, where each run is a card. Reset the database afterwards.',
    },
    {
      screen: "Analysis & NCR Report (RDP-444)",
      loginAs: abenaTetteh.email,
      path: `/projects/<the id of ${requestId}>/tools/04F-P6.4`,
      expect:
        'EXP-01 to EXP-04, each Supported: found 11.70 % WB, 4.80 %, 4.01 MJ/kg H2O and 0.10 % WB. Hypotheses supported 4 of 4 and Outcome "Idea supported". Main effects has nine rows; FAC-01 on VAR-02 is 13.55, 11.85, 11.00 and -2.55. The plots open large and again with Edit. The question is on Yes over NCR-01 to NCR-03, all Closed, then NCRs closed 3 of 3, and five lines Passed. The question on No says "The log below has a deviation." NCR-01 on In Review shows 2 of 3 and its line Failed. With RUN-06, RUN-08 and RUN-09 Excluded on P6.3, EXP-01 has No verdict and "EXP-01 needs at least 2 valid runs." is under the table. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "The checks of the experiments (RDP-444)",
      loginAs: abenaTetteh.email,
      path: `/projects/<the id of ${requestId}>/phases/04F`,
      expect:
        'P6 Experiments, Open, RG-6. Four screens. CHK-01 to CHK-07 Passed: "4 hypotheses, 10 runs, 22 replicates", "Approved", "5 of 5", "3.24%", "10 of 10 valid", "4 of 4 supported" and "3 of 3". REL-01 to REL-04 on Checked. Sign three times, as DE, AN and TE, and Submit for review works. With the final moisture of RUN-08 on 12.3 on P6.3 the box Result says "Tests disprove the idea" and "Refuted: EXP-01", CHK-06 still passes with "Refuted: EXP-01. Idea disproved.", and the phase can be submitted. As supervisor.cl3@university.example it then has Send back, Open thesis only and Approve. After Open thesis only with a reason P7 says Skipped and P8 is open; Approve instead opens P7. Either way Linked projects is Blocked. Reset the database afterwards.',
    },
    {
      screen: "The experiments, as the supervisor (RDP-443)",
      loginAs: mensahBonsu.email,
      path: `/projects/<the id of ${requestId}>/tools/04F-P6.1`,
      expect:
        'The four screens as text, with comments and nothing to type in. When the student changes a target, the box Test plan says "Changed after approval"; asked again, Cassava Flash Dryer Experiments is in the box Test plans of /reviews, and Review opens P6.1 with Approve test plan and Ask for changes above it. Ask for changes with no text says "Say what needs changing." Minimum DOE runs 8, Minimum replicates per run 2 and Maximum relative uncertainty 3.5% are on the page Limits; on 3 the last one makes CHK-04 say "Over 3%: UNC-05." Reset the database afterwards.',
    },
  ],
}
