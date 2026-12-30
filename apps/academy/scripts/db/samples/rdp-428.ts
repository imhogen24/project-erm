import { createFakeTransport } from "@imhogen/engine/email"
import { rolesOn } from "@imhogen/engine/permissions"
import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { phaseReleases, phaseSubmissions, projectPhases } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { gateOf } from "@/lib/gates"
import type { SigningRole } from "@/lib/phase-signers"
import {
  DATA_REPORT,
  EVIDENCE_AND_PRIOR_ART,
  FIELD_LOG,
  INSTRUMENT_LOG,
  INVESTIGATION_PLAN,
  PROBLEM_FILTER,
  RESEARCH_AIMS,
  RESEARCH_BRIEF,
  SEARCH_STRATEGY,
  SOURCE_LOG,
  SOURCE_SCREENING,
  STAKEHOLDER_CONTEXT,
  SYNTHESIS_AND_GAPS,
} from "@/lib/tool-id"
import { approvePhase } from "@/server/phases/decide-phase"
import { readPhase } from "@/server/phases/read-phase"
import { signPhase, tickRelease } from "@/server/phases/sign-phase"
import { submitPhase } from "@/server/phases/submit-phase"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"
import { workbookTools } from "@/server/workbook-tools"

import { atKnust, mensahBonsu, type SeedPerson } from "../seed-data"
import { sampleParameters, sampleReadings } from "../seed-field-readings"
import { sampleClarifications, sampleInquiry } from "../seed-inquiry"
import {
  sampleInstruments,
  samplePlan,
  sampleSources,
} from "../seed-investigation"
import { sampleEvidence, sampleSynthesis } from "../seed-evidence"
import { sampleScreening, sampleSearch } from "../seed-literature"
import { sampleContext, sampleProblems } from "../seed-problem"
import { startScreens } from "../seed-reviews"
import { fillScreens } from "../seed-screens"
import {
  sampleProject,
  workingDaysBefore,
  type IdOf,
} from "../seed-supervisors"
import type { Sample } from "./sample"

// A research team in its third phase, the sample of workbook 04C. Its first two phases
// have the answers of IGA-2026-419, submitted and approved.

const akosuaFrimpong: SeedPerson = {
  name: "Akosua Frimpong",
  email: "literature.lead@university.example",
  details: atKnust("student", "+233 24 678 9012"),
}

const requestId = "IGA-2026-428"

const workspace = "Drying Literature Team 2026"

const INVESTIGATION = "04B"

const LITERATURE = "04C"

const firstSigners: SigningRole[] = ["PL", "DE", "AN"]

const secondSigners: SigningRole[] = ["DE", "AN", "TE"]

// Working days before the seed.
const DAYS_AGO = {
  firstSubmitted: 9,
  firstApproved: 7,
  submitted: 5,
  approved: 3,
} as const

const literatureScreens = [
  { by: akosuaFrimpong, toolId: SEARCH_STRATEGY, values: sampleSearch },
  { by: akosuaFrimpong, toolId: SOURCE_SCREENING, values: sampleScreening },
  {
    by: akosuaFrimpong,
    toolId: EVIDENCE_AND_PRIOR_ART,
    values: sampleEvidence,
    drawings: [{ field: "prismaDiagram", picture: "prisma-flow" }],
  },
  { by: akosuaFrimpong, toolId: SYNTHESIS_AND_GAPS, values: sampleSynthesis },
]

// Hands in the second phase and has it approved, as the app does it, then fills in the
// third. Each step runs only on what the one before it left, so what somebody changed by
// hand stays as it is.
async function reachLiterature(database: Database, idOf: IdOf): Promise<void> {
  const project = await sampleProject(database, requestId)

  if (!project || project.status !== "active") {
    return
  }

  const projectId = project.id
  const at = { projectId, workbook: INVESTIGATION } as const
  const today = new Date()

  // Seeding never sends a real email.
  const as = async ({ email }: SeedPerson) => ({
    database,
    actor: await idOf(email),
    transport: createFakeTransport(),
  })

  const team = await as(akosuaFrimpong)
  const lecturer = await as(mensahBonsu)
  const held = await rolesOn(database, team.actor, projectId)

  const isTeamAsSeeded =
    [...firstSigners, ...secondSigners].every((role) => held.includes(role)) &&
    (await isConfirmedSupervisor(database, {
      projectId,
      personId: lecturer.actor,
    }))

  if (!isTeamAsSeeded) {
    return
  }

  const view = () => readPhase({ ctx: team, input: at })

  const stateOf = async (workbook: Workbook) => {
    const [phase] = await database
      .select({ state: projectPhases.state })
      .from(projectPhases)
      .where(
        and(
          eq(projectPhases.projectId, projectId),
          eq(projectPhases.workbook, workbook)
        )
      )

    return phase?.state
  }

  const submissions = await database
    .select({ decision: phaseSubmissions.decision })
    .from(phaseSubmissions)
    .where(
      and(
        eq(phaseSubmissions.projectId, projectId),
        eq(phaseSubmissions.workbook, INVESTIGATION)
      )
    )

  if ((await stateOf(INVESTIGATION)) === "open" && submissions.length === 0) {
    const now = workingDaysBefore(DAYS_AGO.submitted, today)

    for (const { id: item, isChecked } of (await view()).releases) {
      if (!isChecked) {
        await tickRelease({
          ctx: team,
          input: { ...at, item, isChecked: true },
          now,
        })
      }
    }

    // Somebody changed an answer or a limit by hand.
    if (!(await view()).isComplete) {
      return
    }

    for (const role of secondSigners) {
      const { version, signOffs } = await view()

      if (signOffs.some(({ key, date }) => key === role && !date)) {
        await signPhase({
          ctx: team,
          input: { ...at, role, version, comment: "" },
          now,
        })
      }
    }

    await startScreens(database, at, DAYS_AGO.submitted, today)
    await submitPhase({ ctx: team, input: at, now })
  }

  const { waitingId } = await view()

  if (waitingId && submissions.every(({ decision }) => decision === null)) {
    await approvePhase({
      ctx: lecturer,
      input: { ...at, submissionId: waitingId },
      now: workingDaysBefore(DAYS_AGO.approved, today),
    })
  }

  const built = workbookTools[LITERATURE] ?? []

  await fillScreens(
    database,
    {
      projectId,
      requestId,
      records: literatureScreens.filter(({ toolId }) => built.includes(toolId)),
    },
    idOf
  )

  const answered = new Set(
    (
      await database
        .select({ item: phaseReleases.item })
        .from(phaseReleases)
        .where(
          and(
            eq(phaseReleases.projectId, projectId),
            eq(phaseReleases.workbook, LITERATURE)
          )
        )
    ).map(({ item }) => item)
  )

  if ((await stateOf(LITERATURE)) === "open") {
    for (const { id: item } of gateOf(LITERATURE).releases) {
      if (!answered.has(item)) {
        await tickRelease({
          ctx: team,
          input: { projectId, workbook: LITERATURE, item, isChecked: true },
          now: workingDaysBefore(DAYS_AGO.approved, today),
        })
      }
    }
  }
}

const by = akosuaFrimpong

export const literatureReview: Sample = {
  people: [akosuaFrimpong],
  workspaces: [
    {
      name: workspace,
      plan: "academy_free",
      owner: akosuaFrimpong,
      members: [],
    },
  ],
  project: {
    requestId,
    name: "Cassava Drying Literature Review",
    serviceTrack: "AC-RD",
    workspace,
    team: [{ person: akosuaFrimpong, role: "PL" }],
    leaderAlso: ["DE", "AN", "TE"],
    details: {
      problemStatement:
        "Teams design cassava dryers without knowing what has been measured or patented before, and repeat tests others have done. Find what is known about flash drying, solar and biomass heat and safe cassava flour, and what is still missing.",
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
    calendarDaysAgo: 11,
    askedDaysAgo: 12,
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
        daysAgo: DAYS_AGO.firstSubmitted,
      },
      approved: { by: mensahBonsu, daysAgo: DAYS_AGO.firstApproved },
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
  more: reachLiterature,
  previews: [
    {
      screen: "Search & Keywords (RDP-428)",
      loginAs: akosuaFrimpong.email,
      path: `/projects/<the id of ${requestId}, from its tile>/tools/04C-P3.1`,
      expect:
        'Literature and earlier inventions at the left holds Checks and sign-off, Search & Keywords, Source Screening Log, Evidence & Prior Art and Synthesis & Gaps. P3.1 starts with the notice that this is a technical review only, then REV-01 to REV-04, all Locked, with Review limits locked 4 of 4, then QRY-01 to QRY-05 with 42, 28, 19, 10 and 10 as Net Unique, Searches executed 5 of 5, Total records 134, Duplicates 25 and Unique records 109. Research Question / Objective lists RQ-01 to RQ-05 and OBJ-01 to OBJ-04 of the approved first phase. Duplicates of 50 on QRY-01 says "This is more than the records found." at once, with - as its Net Unique, and 2.5 "Enter a whole number of 0 or more." Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "Source Screening Log (RDP-428)",
      loginAs: akosuaFrimpong.email,
      path: `/projects/<the id of ${requestId}>/tools/04C-P3.2`,
      expect:
        "LIT-01 to LIT-10, eight of them Included with Yes under Include?, LIT-09 and LIT-10 excluded with a reason, and Sources decided 10 of 10. Then 99 as the number dropped, and the funnel, where nobody can type: 134, 109, 9 and 8 records, shares -, 100%, 8.3% and 7.3%, drops 25, 100, 1 and 0, all Pass, with Records not accounted for 0. Typing 96 shows 3 at once, and 101 shows -2. LIT-05 on Pending shows - under Include? and Low on stage 4. LIT-01 on Excluded (Full) opens Reason Excluded, and the source counts nowhere until it is filled in. Set each back before the next (99 dropped, LIT-01 and LIT-05 on Included). With QRY-05 on Planned and saved on P3.1, Records not accounted for is -10. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.",
    },
    {
      screen: "Evidence & Prior Art (RDP-429)",
      loginAs: akosuaFrimpong.email,
      path: `/projects/<the id of ${requestId}>/tools/04C-P3.3`,
      expect:
        'EVD-01 to EVD-08 picking LIT-01 to LIT-08 (LIT-09 and LIT-10 are not offered), with Citations verified 8 of 8 and Included sources with no evidence -. Then the technical-review notice, PAT-01 to PAT-04 on No (Tech Only) and Reviewed with Prior art reviewed 4 of 4, and the PRISMA flow and mechanism map drawing, which opens again with Edit. Marking PAT-02 as Blocked (Legal Claim) turns its row red and Prior art reviewed to 3 of 4; removing EVD-08 shows 7 of 7 and LIT-08 as Included sources with no evidence. Setting LIT-05 to Pending on P3.2 makes EVD-05 say "LIT-05 is not one of the options" here. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "Synthesis & Gaps (RDP-429)",
      loginAs: akosuaFrimpong.email,
      path: `/projects/<the id of ${requestId}>/tools/04C-P3.4`,
      expect:
        "SYN-01 to SYN-04 picking EVD-01 to EVD-08, with Evidence in no theme None, Themes verified 4 of 4 and Uncited claims 0. Then GAP-R01 to GAP-R04 routed to P4 Compare technologies through P7 Proof of concept (single pick), with Gaps routed 4 of 4. Setting Routed? of GAP-R02 to No shows 3 of 4 at once. With Cite Verified? of EVD-02 on No on P3.3, Themes verified is 3 of 4 and Uncited claims 1. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.",
    },
    {
      screen: "The checks of the literature review (RDP-429)",
      loginAs: akosuaFrimpong.email,
      path: `/projects/<the id of ${requestId}>/phases/04C`,
      expect:
        'P3 Literature and earlier inventions, Open, RG-3. Four screens with Nothing missing; CHK-01 Passed with "4 of 4 review limits, 5 of 5 searches, 109 unique records", CHK-02 with "134 found, 109 unique, 9 read in full, 8 included", CHK-03 with "8 included, 2 excluded, 0 pending", CHK-04 with "8 of 8 evidence rows", CHK-05 with "4 of 4 prior-art rows, 0 legal claims" and CHK-06 with "4 of 4 themes, 4 of 4 gaps, 0 uncited claims"; REL-01 to REL-04 on Checked, and DE, AN and PL to sign, which nobody did. With Cite Verified? of EVD-02 on No, CHK-04 names EVD-02 and CHK-06 says "No verified evidence: SYN-02." With PAT-02 on Blocked (Legal Claim), CHK-05 names PAT-02 and blocks submit. With GAP-R02 on No, CHK-06 names GAP-R02. Restore each, sign as DE, AN and PL, and Submit for review works. Reset the database afterwards.',
    },
    {
      screen: "The literature review, as the supervisor (RDP-429)",
      loginAs: mensahBonsu.email,
      path: `/projects/<the id of ${requestId}>/limits`,
      expect:
        'Minimum searches 4, Minimum unique records 50, Minimum included sources 8 and Minimum evidence rows 6, all At least and used in P3 Literature and earlier inventions. On 9 evidence rows, CHK-04 says "Only 8 of 9 evidence rows are complete." Set it back to 6. All four screens read as text, with nothing to type in but a comment. Approving locks the phase and opens P4 Compare technologies.',
    },
  ],
}
