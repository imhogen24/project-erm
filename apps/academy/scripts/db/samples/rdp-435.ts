import { createFakeTransport } from "@imhogen/engine/email"
import { rolesOn } from "@imhogen/engine/permissions"
import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { phaseReleases, phaseSubmissions, projectPhases } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { gateOf } from "@/lib/gates"
import type { SigningRole } from "@/lib/phase-signers"
import {
  REQS_AND_CONSTRAINTS,
  RISK_AND_GO_NO_GO,
  SUBSYSTEMS_AND_TRL,
  TRADE_STUDY_AND_SUPPLY,
} from "@/lib/tool-id"
import { approvePhase } from "@/server/phases/decide-phase"
import { readPhase } from "@/server/phases/read-phase"
import { signPhase, tickRelease } from "@/server/phases/sign-phase"
import { submitPhase } from "@/server/phases/submit-phase"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

import {
  atKnust,
  mensahBonsu,
  type SeedPerson,
  type SeedScreens,
} from "../seed-data"
import {
  sampleRequirements,
  sampleRiskAndDecision,
  sampleSubsystems,
  sampleTradeStudy,
} from "../seed-feasibility"
import { startScreens } from "../seed-reviews"
import { fillScreens } from "../seed-screens"
import {
  sampleProject,
  workingDaysBefore,
  type IdOf,
} from "../seed-supervisors"
import { benchmarkSample, benchmarkScreens, literatureScreens } from "./rdp-433"
import type { Sample } from "./sample"

// A research team in its fifth phase, the sample of workbook 04E. Its first four phases
// have the answers of IGA-2026-433, submitted and approved.

const adjoaFrimpong: SeedPerson = {
  name: "Adjoa Frimpong",
  email: "feasibility.lead@university.example",
  details: atKnust("student", "+233 24 890 1234"),
}

const by = adjoaFrimpong

const requestId = "IGA-2026-435"

const workspace = "Dryer Feasibility Team 2026"

const INVESTIGATION = "04B"

const LITERATURE = "04C"

const BENCHMARK = "04D"

const FEASIBILITY = "04E"

const signers = {
  [INVESTIGATION]: ["DE", "AN", "TE"],
  [LITERATURE]: ["PL", "DE", "AN"],
  [BENCHMARK]: ["PL", "DE", "AN"],
} as const satisfies Partial<Record<Workbook, readonly SigningRole[]>>

const firstSigners: SigningRole[] = ["PL", "DE", "AN"]

// Working days before the seed.
const DAYS_AGO = {
  first: { submitted: 19, approved: 17 },
  [INVESTIGATION]: { submitted: 14, approved: 12 },
  [LITERATURE]: { submitted: 9, approved: 7 },
  [BENCHMARK]: { submitted: 5, approved: 3 },
} as const

type PhaseAt = { projectId: string; workbook: Workbook }

type Records = SeedScreens["records"]

// The answers of the other team, filled in by this one.
const asOurs = (records: Records): Records =>
  records.map((record) => ({ ...record, by }))

const oursOf = (teams: SeedScreens[] = []): SeedScreens[] =>
  teams.map(({ records }) => ({ requestId, records: asOurs(records) }))

const feasibilityScreens: Records = [
  { by, toolId: REQS_AND_CONSTRAINTS, values: sampleRequirements },
  { by, toolId: SUBSYSTEMS_AND_TRL, values: sampleSubsystems },
  { by, toolId: TRADE_STUDY_AND_SUPPLY, values: sampleTradeStudy },
  { by, toolId: RISK_AND_GO_NO_GO, values: sampleRiskAndDecision },
]

// Hands in the second, the third and the fourth phase and has each approved, as the app
// does it, then fills in the fifth. Each step runs only on what the one before it left,
// so what somebody changed by hand stays as it is.
async function reachFeasibility(database: Database, idOf: IdOf): Promise<void> {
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

  const team = await as(adjoaFrimpong)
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

  const fill = (records: Records) =>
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
  await fill(asOurs(literatureScreens))
  await passPhase(LITERATURE)
  await fill(asOurs(benchmarkScreens))
  await passPhase(BENCHMARK)

  await fill(feasibilityScreens)

  if (await isOpen(FEASIBILITY)) {
    await tickReleases(
      FEASIBILITY,
      workingDaysBefore(DAYS_AGO[BENCHMARK].approved, today)
    )
  }
}

export const feasibilitySample: Sample = {
  people: [adjoaFrimpong],
  workspaces: [
    {
      name: workspace,
      plan: "academy_free",
      owner: adjoaFrimpong,
      members: [],
    },
  ],
  project: {
    requestId,
    name: "Cassava Flash Dryer Feasibility",
    serviceTrack: "AC-RD",
    workspace,
    team: [{ person: adjoaFrimpong, role: "PL" }],
    leaderAlso: ["DE", "AN", "TE"],
    details: {
      problemStatement:
        "A hybrid of solar heat and a biomass gasifier came out best for drying cassava mash at 1,000 kg/hr. Find out whether a cooperative in Ghana can have it built, pay for it and run it, before any money goes into experiments.",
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
    calendarDaysAgo: 21,
    askedDaysAgo: 22,
  },
  screens: oursOf(benchmarkSample.screens),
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
        signatures: firstSigners.map((role) => ({ by, role })),
        by,
        daysAgo: DAYS_AGO.first.submitted,
      },
      approved: { by: mensahBonsu, daysAgo: DAYS_AGO.first.approved },
    },
  ],
  nextScreens: oursOf(benchmarkSample.nextScreens),
  more: reachFeasibility,
  previews: [
    {
      screen: "Req & Constraints (RDP-435)",
      loginAs: adjoaFrimpong.email,
      path: `/projects/<the id of ${requestId}, from its tile>/tools/04E-P5.1`,
      expect:
        'Feasibility in the menu holds Checks and sign-off, Req & Constraints, Subsystems & TRL, Trade Study & Supply and Risk & Go-No-Go. P5.1 has REQ-01 to REQ-06 with Met or conditional 6 of 6 and Blockers 0, then SOL-01 to SOL-03, Primary, Fallback and Baseline. Upstream Ref offers objectives, evidence, boundaries and criteria, and REQ-03 has none; P4 Option offers ALT-01 to ALT-05. REQ-04 on Not Met and Yes under Hard Blocker? shows 5 of 6 and 1. SOL-02 on Primary says "Only one approach can be Primary." and a CAPEX of 0 "This must be more than 0."; each goes once it is right. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "Subsystems & TRL (RDP-435)",
      loginAs: adjoaFrimpong.email,
      path: `/projects/<the id of ${requestId}>/tools/04E-P5.2`,
      expect:
        'Assessed approach is "SOL-01 Hybrid Solar-Thermal + Biomass Gasifier". SUB-01 to SUB-06 with a TRL Gap of 1, 2, 1, 1, 1 and 1; Average current TRL 5.50, Average target TRL 6.67, Subsystems with a gap 6 of 6. GAP-F01 to GAP-F04 with 4 of 4 routed or closed; GAP-F03 is linked to SUB-01 and SUB-03. A Current TRL of 10 says "Enter a whole number from 1 to 9." and its row leaves the averages; a target under the current one says "The target cannot be below the current TRL." With SUB-02 removed, GAP-F01 says "SUB-02 is not one of the options". Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "Trade Study & Supply (RDP-435)",
      loginAs: adjoaFrimpong.email,
      path: `/projects/<the id of ${requestId}>/tools/04E-P5.3`,
      expect:
        'Target Capacity 2400. Annual OPEX 139,200, 220,800 and 468,000, savings 328,800, 247,200 and 0, payback 0.75, 0.75 and "-", all within the cap, then a chart with two bars for each of three approaches, and OPS-01 to OPS-05, all Pass, with 5 of 5. Fuel OPEX of SOL-01 on 195 shows savings 0 and Never at once, and the chart follows. A fourth approach on P5.1, once saved, has a row here; removing it moves no other number. OPS-02 on Unverified says Fail and 4 of 5. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "Risk & Go-No-Go (RDP-436)",
      loginAs: adjoaFrimpong.email,
      path: `/projects/<the id of ${requestId}>/tools/04E-P5.4`,
      expect:
        'RSK-01 to RSK-06: RSK-01 shows Init Score 16 and Resid Score 6; RSK-06 has Risk Area Supply Chain and "-" under Subsystem. Totals show Highest initial score 16, Highest residual score 6 and Critical risks open 0. What the result rests on has five rows, all Passed: Requirements (6 of 6 met or conditional, 0 blockers), Subsystems & TRL (Average TRL 5.50, 6 gaps to close), Cost & Payback (SOL-01: GHS 245,000, 0.75 years), Local Readiness (5 of 5 passed) and Risks (Highest residual 6, 0 critical). Formal feasibility result holds Conditionally Feasible, Target Downstream Scope "P6, then P7", and the justification. Typing 6 for Init S shows "Enter a whole number from 1 to 5."; Post 3 and 4 on RSK-01 shows Resid Score 12, Critical risks open 1 and Risks Failed. Picking Feasible updates Target Downstream Scope and makes CHK-05 name the conditional rows. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "The checks of the feasibility study (RDP-435, RDP-436)",
      loginAs: adjoaFrimpong.email,
      path: `/projects/<the id of ${requestId}>/phases/04E`,
      expect:
        'P5 Feasibility, Open, RG-5. CHK-01 to CHK-05 all Passed: CHK-04 with "6 risks" and CHK-05 with "Conditionally Feasible, 5 of 5 points pass"; REL-01 to REL-04 on Checked, and nobody signed. Signing PL, DE and AN enables Submit for review. With Fuel OPEX of SOL-01 on 195 on P5.3, Cost & Payback is Failed and CHK-05 says SOL-01 never pays back. With REQ-04 on Not Met on P5.1, Conditionally Feasible fails CHK-05, while Not Currently Feasible passes CHK-05 with "Points that fail: Requirements." Reset the database afterwards.',
    },
    {
      screen: "The feasibility study, as the supervisor (RDP-435, RDP-436)",
      loginAs: mensahBonsu.email,
      path: `/projects/<the id of ${requestId}>/limits`,
      expect:
        "Minimum feasibility requirements 6, Minimum subsystems 5, CAPEX ceiling 265,000 GHS (At most), Minimum average TRL 4.5 (At least) and Maximum payback 2 years (At most), all used in P5 Feasibility. With 200000 as CAPEX ceiling, P5.3 shows No for SOL-01 and SOL-03 under CAPEX Within Cap?, and Cost & Payback on P5.4 and CHK-05 fail. Set it back to 265000. All four screens read as text, with nothing to type in but a comment.",
    },
  ],
}
