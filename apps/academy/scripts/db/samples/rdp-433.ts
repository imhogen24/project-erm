import { createFakeTransport } from "@imhogen/engine/email"
import { rolesOn } from "@imhogen/engine/permissions"
import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { phaseReleases, phaseSubmissions, projectPhases } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { gateOf } from "@/lib/gates"
import type { SigningRole } from "@/lib/phase-signers"
import {
  CRITERIA_AND_WEIGHTS,
  DATA_REPORT,
  EVIDENCE_AND_PRIOR_ART,
  FIELD_LOG,
  INSTRUMENT_LOG,
  INVESTIGATION_PLAN,
  NORMALIZED_MCDA,
  PROBLEM_FILTER,
  RESEARCH_AIMS,
  RESEARCH_BRIEF,
  SEARCH_STRATEGY,
  SENSITIVITY_AND_GAPS,
  SOURCE_LOG,
  SOURCE_SCREENING,
  STAKEHOLDER_CONTEXT,
  SYNTHESIS_AND_GAPS,
  TECH_REGISTRY,
} from "@/lib/tool-id"
import { approvePhase } from "@/server/phases/decide-phase"
import { readPhase } from "@/server/phases/read-phase"
import { signPhase, tickRelease } from "@/server/phases/sign-phase"
import { submitPhase } from "@/server/phases/submit-phase"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

import { sampleCriteria, sampleRegistry } from "../seed-benchmark"
import { atKnust, mensahBonsu, type SeedPerson } from "../seed-data"
import { sampleEvidence, sampleSynthesis } from "../seed-evidence"
import { sampleParameters, sampleReadings } from "../seed-field-readings"
import { sampleClarifications, sampleInquiry } from "../seed-inquiry"
import {
  sampleInstruments,
  samplePlan,
  sampleSources,
} from "../seed-investigation"
import { sampleScreening, sampleSearch } from "../seed-literature"
import { sampleMcda, sampleSensitivity } from "../seed-mcda"
import { sampleContext, sampleProblems } from "../seed-problem"
import { startScreens } from "../seed-reviews"
import { fillScreens } from "../seed-screens"
import {
  sampleProject,
  workingDaysBefore,
  type IdOf,
} from "../seed-supervisors"
import type { Sample } from "./sample"

// A research team in its fourth phase, the sample of workbook 04D. Its first three
// phases have the answers of IGA-2026-428, submitted and approved.

const efuaAsante: SeedPerson = {
  name: "Efua Asante",
  email: "benchmark.lead@university.example",
  details: atKnust("student", "+233 24 789 0123"),
}

const by = efuaAsante

const requestId = "IGA-2026-433"

const workspace = "Dryer Benchmark Team 2026"

const INVESTIGATION = "04B"

const LITERATURE = "04C"

const BENCHMARK = "04D"

const signers = {
  [INVESTIGATION]: ["DE", "AN", "TE"],
  [LITERATURE]: ["PL", "DE", "AN"],
} as const satisfies Partial<Record<Workbook, readonly SigningRole[]>>

const firstSigners: SigningRole[] = ["PL", "DE", "AN"]

// Working days before the seed.
const DAYS_AGO = {
  first: { submitted: 14, approved: 12 },
  [INVESTIGATION]: { submitted: 9, approved: 7 },
  [LITERATURE]: { submitted: 5, approved: 3 },
} as const

type PhaseAt = { projectId: string; workbook: Workbook }

export const literatureScreens = [
  { by, toolId: SEARCH_STRATEGY, values: sampleSearch },
  { by, toolId: SOURCE_SCREENING, values: sampleScreening },
  {
    by,
    toolId: EVIDENCE_AND_PRIOR_ART,
    values: sampleEvidence,
    drawings: [{ field: "prismaDiagram", picture: "prisma-flow" }],
  },
  { by, toolId: SYNTHESIS_AND_GAPS, values: sampleSynthesis },
]

// In this order: each names the rows of those before it by their IDs.
export const benchmarkScreens = [
  { by, toolId: CRITERIA_AND_WEIGHTS, values: sampleCriteria },
  { by, toolId: TECH_REGISTRY, values: sampleRegistry },
  { by, toolId: NORMALIZED_MCDA, values: sampleMcda },
  {
    by,
    toolId: SENSITIVITY_AND_GAPS,
    values: sampleSensitivity,
    drawings: [{ field: "radarMap", picture: "dryer-radar" }],
  },
]

// Hands in the second and the third phase and has each approved, as the app does it,
// then fills in the fourth. Each step runs only on what the one before it left, so what
// somebody changed by hand stays as it is.
async function reachBenchmark(database: Database, idOf: IdOf): Promise<void> {
  const project = await sampleProject(database, requestId)

  if (!project || project.status !== "active") {
    return
  }

  const projectId = project.id
  const today = new Date()

  // Seeding never sends a real email.
  const as = async ({ email }: SeedPerson) => ({
    database,
    actor: await idOf(email),
    transport: createFakeTransport(),
  })

  const team = await as(efuaAsante)
  const lecturer = await as(mensahBonsu)
  const held = await rolesOn(database, team.actor, projectId)

  const isTeamAsSeeded =
    [...firstSigners, ...signers[INVESTIGATION]].every((role) =>
      held.includes(role)
    ) &&
    (await isConfirmedSupervisor(database, {
      projectId,
      personId: lecturer.actor,
    }))

  if (!isTeamAsSeeded) {
    return
  }

  const isOpen = async (workbook: Workbook) => {
    const [phase] = await database
      .select({ state: projectPhases.state })
      .from(projectPhases)
      .where(
        and(
          eq(projectPhases.projectId, projectId),
          eq(projectPhases.workbook, workbook)
        )
      )

    return phase?.state === "open"
  }

  const fill = (records: typeof literatureScreens | typeof benchmarkScreens) =>
    fillScreens(database, { projectId, requestId, records }, idOf)

  // Yes to each release row that nobody has answered yet.
  async function tickReleases(workbook: Workbook, now: Date) {
    const answered = await database
      .select({ item: phaseReleases.item })
      .from(phaseReleases)
      .where(
        and(
          eq(phaseReleases.projectId, projectId),
          eq(phaseReleases.workbook, workbook)
        )
      )

    for (const { id } of gateOf(workbook).releases) {
      if (!answered.some(({ item }) => item === id)) {
        await tickRelease({
          ctx: team,
          input: { projectId, workbook, item: id, isChecked: true },
          now,
        })
      }
    }
  }

  async function passPhase(workbook: keyof typeof signers) {
    const at: PhaseAt = { projectId, workbook }
    const daysAgo = DAYS_AGO[workbook]
    const view = () => readPhase({ ctx: team, input: at })

    const submissions = await database
      .select({ decision: phaseSubmissions.decision })
      .from(phaseSubmissions)
      .where(
        and(
          eq(phaseSubmissions.projectId, projectId),
          eq(phaseSubmissions.workbook, workbook)
        )
      )

    if ((await isOpen(workbook)) && submissions.length === 0) {
      const now = workingDaysBefore(daysAgo.submitted, today)

      await tickReleases(workbook, now)

      // Somebody changed an answer or a limit by hand.
      if (!(await view()).isComplete) {
        return
      }

      for (const role of signers[workbook]) {
        const { version, signOffs } = await view()

        if (signOffs.some(({ key, date }) => key === role && !date)) {
          await signPhase({
            ctx: team,
            input: { ...at, role, version, comment: "" },
            now,
          })
        }
      }

      await startScreens(database, at, daysAgo.submitted, today)
      await submitPhase({ ctx: team, input: at, now })
    }

    const { waitingId } = await view()

    if (waitingId && submissions.every(({ decision }) => decision === null)) {
      await approvePhase({
        ctx: lecturer,
        input: { ...at, submissionId: waitingId },
        now: workingDaysBefore(daysAgo.approved, today),
      })
    }
  }

  await passPhase(INVESTIGATION)
  await fill(literatureScreens)
  await passPhase(LITERATURE)

  await fill(benchmarkScreens)

  if (await isOpen(BENCHMARK)) {
    await tickReleases(
      BENCHMARK,
      workingDaysBefore(DAYS_AGO[LITERATURE].approved, today)
    )
  }
}

export const benchmarkSample: Sample = {
  people: [efuaAsante],
  workspaces: [
    {
      name: workspace,
      plan: "academy_free",
      owner: efuaAsante,
      members: [],
    },
  ],
  project: {
    requestId,
    name: "Cassava Dryer Technology Comparison",
    serviceTrack: "AC-RD",
    workspace,
    team: [{ person: efuaAsante, role: "PL" }],
    leaderAlso: ["DE", "AN", "TE"],
    details: {
      problemStatement:
        "Small cassava processors can choose between diesel, biomass, solar, hybrid and electric dryers, but every maker quotes numbers on another basis. Compare the options at one throughput and one moisture range, and find which one serves a 1,000 kg/hr mill in Ghana best.",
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
    calendarDaysAgo: 16,
    askedDaysAgo: 17,
  },
  screens: [
    {
      requestId,
      records: [
        { by, toolId: PROBLEM_FILTER, values: sampleProblems },
        {
          by,
          toolId: STAKEHOLDER_CONTEXT,
          values: sampleContext,
          drawings: [{ field: "contextDiagram", picture: "research-context" }],
        },
        { by, toolId: RESEARCH_AIMS, values: sampleInquiry },
        { by, toolId: RESEARCH_BRIEF, values: sampleClarifications },
      ],
    },
  ],
  reviews: [
    {
      requestId,
      limits: [],
      releasedBy: by,
      submitted: {
        signatures: firstSigners.map((role) => ({ by, role })),
        by,
        daysAgo: DAYS_AGO.first.submitted,
      },
      approved: { by: mensahBonsu, daysAgo: DAYS_AGO.first.approved },
    },
  ],
  nextScreens: [
    {
      requestId,
      records: [
        { by, toolId: INVESTIGATION_PLAN, values: samplePlan },
        { by, toolId: SOURCE_LOG, values: sampleSources },
        { by, toolId: INSTRUMENT_LOG, values: sampleInstruments },
        {
          by,
          toolId: FIELD_LOG,
          values: sampleReadings,
          drawings: [{ field: "setupPhotos", picture: "field-setup" }],
        },
        { by, toolId: DATA_REPORT, values: sampleParameters },
      ],
    },
  ],
  more: reachBenchmark,
  previews: [
    {
      screen: "Criteria & Weights (RDP-433)",
      loginAs: efuaAsante.email,
      path: `/projects/<the id of ${requestId}, from its tile>/tools/04D-P4.1`,
      expect:
        'Compare technologies at the left holds Checks and sign-off, Criteria & Weights, Tech & Market Registry, Normalized MCDA & Chart and Sensitivity & Gaps. P4.1 has BND-01 to BND-04, all Yes and Locked, with Boundaries locked 4 of 4, then CRT-01 to CRT-06 with 25, 20, 20, 15, 10 and 10 %, Criteria approved 6 of 6 and Total weight 100.0%. CRT-06 on 8 shows 98.0% at once and "The weights total 98.0%. They must total 100%." under the table; 0 says "The weight must be more than 0." A second criterion with the name of CRT-01 says so on both. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "Tech & Market Registry (RDP-433)",
      loginAs: efuaAsante.email,
      path: `/projects/<the id of ${requestId}>/tools/04D-P4.2`,
      expect:
        'ALT-01 to ALT-05, with Options included 5 of 5, Measured or from literature 4 of 5, High credibility 3 of 5 and Average TRL 8.0. Then the grid, ALT-01 Diesel to ALT-05 Electric across and CRT-01 to CRT-06 down, with Values filled in 30 of 30. A TRL of 10 or 6.5 says "Enter a whole number from 1 to 9.", a Data Year of 25 "Enter a year, such as 2025." ALT-05 on No shows 4 of 5, 4 of 4, 3 of 4 and 7.8, still 30 of 30. An emptied value of ALT-02 shows 29 of 30. A sixth option is in the grid at once and keeps its values after a reload; removing it moves no other number. A new name of CRT-01 on P4.1 is here once it is saved. Check light, dark, the keyboard alone and 375px, where each row is a card and the grid shows one option at a time. Reset the database afterwards.',
    },
    {
      screen: "Normalized MCDA & Chart (RDP-434)",
      loginAs: efuaAsante.email,
      path: `/projects/<the id of ${requestId}>/tools/04D-P4.3`,
      expect:
        'The matrix has ALT-01 Diesel to ALT-05 Electric across, CRT-01 to CRT-06 with their Weight down, the Weighted total 100.0%, 2.85, 3.47, 4.51, 2.80 and 2.99, and Rank 4, 2, 1, 5 and 3; nothing in it can be typed. Winner says "ALT-03 Hybrid, 4.51", then a chart with five bars and TRD-01 to TRD-04. ALT-03 in two rows says "ALT-03 is already in another row." With ALT-04 on No on P4.2, saved, it shows "-" and has no bar, ALT-03 has 4.72, and TRD-04 is a wrong answer. Check light, dark, the keyboard alone and 375px, where the matrix shows one option at a time. Reset the database afterwards.',
    },
    {
      screen: "Sensitivity & Gaps (RDP-434)",
      loginAs: efuaAsante.email,
      path: `/projects/<the id of ${requestId}>/tools/04D-P4.4`,
      expect:
        'SEN-01 to SEN-03 with the weights they test, such as "CRT-04 25.0%, CRT-02 10.0%", ALT-03 as winner and Yes. Then the scores in each scenario with their Base Case, Base winner ALT-03 Hybrid, Same winner 3 of 3 and Robust winner; GAP-B01 to GAP-B04, 4 of 4 routed or closed; and the radar picture. CRT-04 on both sides says "Pick another criterion than under More Weight On." GAP-B04 on Open shows 3 of 4 at once. With the weights 10, 10, 10, 52, 10 and 8 on P4.1, saved, SEN-01 has ALT-04, 2 of 3 and Sensitive to weights in red. Routed Phase offers P5 to P7 by name. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "The checks of the comparison (RDP-433)",
      loginAs: efuaAsante.email,
      path: `/projects/<the id of ${requestId}>/phases/04D`,
      expect:
        'P4 Compare technologies, Open, RG-4. Four screens with Nothing missing; CHK-01 Passed with "4 of 4 boundaries, 6 of 6 criteria, weights 100.0%" and CHK-02 with "5 of 5 options included, 30 of 30 values", CHK-03 with "ALT-03 wins with 4.51", CHK-04 with "Same winner in 3 of 3 scenarios" and CHK-05 with "4 of 4 gaps"; REL-01 to REL-04 on Checked, and DE, AN and PL to sign, which nobody did. With CRT-06 on 8, CHK-01 says "The weights total 98.0%. They must total 100%." and the phase cannot be submitted. With a value of ALT-02 emptied, CHK-02 says "Values missing: ALT-02." TRD-02 as Yes — Top Candidate too makes CHK-03 ask to change it, and GAP-B04 on Open is named by CHK-05. Signed by Efua as DE, AN and PL, Submit for review works. Reset the database afterwards.',
    },
    {
      screen: "The comparison, as the supervisor (RDP-433)",
      loginAs: mensahBonsu.email,
      path: `/projects/<the id of ${requestId}>/limits`,
      expect:
        'Minimum options 4 and Minimum criteria 6, both At least and used in P4 Compare technologies. With 6 as Minimum options, P4.2 says "Add at least 6 rows." and CHK-02 "Only 5 of 6 options are included." Set it back to 4. Sensitivity shift is 10%, from 1 to 25; with 15, SEN-02 on P4.4 says "CRT-05 weighs 10.0%, so 15% cannot be taken off." Set it back to 10. The four screens read as text, with nothing to type in but a comment.',
    },
  ],
}
