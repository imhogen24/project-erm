import type { Transaction } from "@imhogen/engine/audit"
import { createFakeTransport } from "@imhogen/engine/email"
import type { ActionContext } from "@imhogen/engine/context"
import { rolesOn } from "@imhogen/engine/permissions"
import { and, eq, sql } from "drizzle-orm"

import type { Database } from "@/db"
import {
  personProjectRoles,
  projectDetails,
  projectInvitations,
  projects,
  supervisorGroups,
  supervisorRequests,
  workspaces,
  type JsonObject,
} from "@/db/schema"
import type { SigningRole } from "@/lib/phase-signers"
import { PARITY_INDEX, toolIdOf } from "@/lib/tool-id"
import { approvePhase } from "@/server/phases/decide-phase"
import { readPhase } from "@/server/phases/read-phase"
import { signPhase } from "@/server/phases/sign-phase"
import { submitPhase } from "@/server/phases/submit-phase"
import { changeRoles } from "@/server/projects/change-people"
import { whyNoNewProject } from "@/server/projects/create-project"
import { askForSupervisor } from "@/server/supervisors/ask-for-supervisor"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"
import { readChapterReview } from "@/server/thesis/read-review"
import { approveChapter, handOverChapter } from "@/server/thesis/review-chapter"

import { handInPhases } from "./hand-in-phases"
import { completeProductPhases, sampleParityValues } from "./peeler-answers"
import {
  FINISHED_PROJECT,
  FOOT_PEDAL_PROJECT,
  GRATER_WORKSPACE,
  portfolioLead,
  portfolioMember,
  waitingProject,
} from "./samples/rdp-410"
import { mensahBonsu, seededGroups } from "./seed-data"
import { seedPaidFee } from "./seed-paid-fee"
import { seedPortfolio } from "./seed-portfolio"
import {
  at9,
  daysSince,
  phaseStateOf,
  phaseSubmissionsOf,
} from "./seed-product-phases"
import { addCalendar, agreeFirstCalendar } from "./seed-projects"
import { startScreens } from "./seed-reviews"
import { fillScreens } from "./seed-screens"
import { sampleProject, workingDaysBefore, type IdOf } from "./seed-supervisors"

const CHAPTER_IDS = [
  "CH-01",
  "CH-02",
  "CH-03",
  "CH-04",
  "CH-05",
  "CH-06",
  "CH-07",
  "CH-08",
  "CH-09",
  "CH-10",
] as const

const chapter = (id: (typeof CHAPTER_IDS)[number], values: JsonObject) => ({
  by: portfolioLead,
  toolId: toolIdOf("02G", id),
  values,
})

// Ten short chapters so P7 passes T-1 and T-2. CH-03 and CH-04 pick approved
// work from P1 and P2.
function shortChapters(machine: string) {
  return [
    chapter("CH-01", {
      sections: [
        {
          heading: "Project overview",
          text: `${machine} — final-year mechanical engineering capstone thesis at KNUST.`,
        },
      ],
      pages: 2,
    }),
    chapter("CH-02", {
      sections: [
        {
          heading: "Abstract",
          text: `Small processors grate cassava by hand or with unguarded drums. This project designed and verified ${machine.toLowerCase()} for safe, single-operator throughput.`,
        },
      ],
      pages: 2,
    }),
    chapter("CH-03", {
      sections: [
        {
          heading: "Master specification",
          text: "The design brief and master specification set measurable targets for throughput, safety guarding and washdown.",
          approved: "02A-P1.6:specifications",
        },
        {
          heading: "System boundary",
          text: "The system boundary runs from root feed at the hopper to grated pulp discharge.",
          approved: "02A-P1.1:contextDiagram",
        },
      ],
      pages: 6,
    }),
    chapter("CH-04", {
      sections: [
        {
          heading: "Concept selection",
          text: "Both the Believe score and the weighted Pugh matrix selected the enclosed drum concept.",
          approved: "02B-P4.3:pugh",
        },
      ],
      pages: 6,
    }),
    chapter("CH-05", {
      sections: [
        {
          heading: "Embodiment and calculations",
          text: "Shaft torque, bearing life and guard clearance calculations meet the required safety factors.",
          approved: "02C-P5a.3-4:calculations",
        },
      ],
      pages: 5,
    }),
    chapter("CH-06", {
      sections: [
        {
          heading: "FEA verification",
          text: "Mesh-converged frame and shaft analyses confirm peak stress stays below allowable yield.",
          approved: "02D-P4.3:results",
        },
      ],
      pages: 5,
    }),
    chapter("CH-07", {
      sections: [
        {
          heading: "CAD tree and parts list",
          text: "The assembly tree, costed bill of materials and 2D drawing pack stay within the budget and mass limits.",
          approved: "02E-P6.1:parts",
        },
      ],
      pages: 5,
    }),
    chapter("CH-08", {
      sections: [
        {
          heading: "Prototype build and tests",
          text: "The fabricated unit passed safety checks, throughput runs and washdown inspection.",
          approved: "02F-P6.3:tests",
        },
      ],
      pages: 5,
    }),
    chapter("CH-09", {
      sections: [
        {
          heading: "Conclusions and next steps",
          text: "Every specification target was met within budget. Field durability over one harvest season is recommended next.",
        },
      ],
      pages: 3,
    }),
    chapter("CH-10", {
      sections: [
        {
          heading: "References and appendix",
          text: "Applicable ISO safety and engineering drawing standards and raw test logs are archived in the project records.",
        },
      ],
      pages: 3,
    }),
  ]
}

const GRATER_DAYS = {
  "02A": [daysSince("2026-09-30"), daysSince("2026-10-01")],
  "02B": [daysSince("2026-10-15"), daysSince("2026-10-16")],
  "02C": [daysSince("2026-11-05"), daysSince("2026-11-06")],
  "02D": [daysSince("2026-11-18"), daysSince("2026-11-19")],
  "02E": [daysSince("2026-12-01"), daysSince("2026-12-02")],
  "02F": [daysSince("2026-12-09"), daysSince("2026-12-10")],
} as const

const P7_SUBMITTED = "2026-12-18"

const FEE_PAID = "2026-12-17"

const P7_APPROVED = "2026-12-21"

// Ensures Kojo holds both CA and TE before P1 is submitted.
async function ensureMemberRoles(
  database: Database,
  projectId: string,
  leader: ActionContext,
  memberId: string
): Promise<void> {
  const held = await rolesOn(database, memberId, projectId)

  if (!held.includes("TE")) {
    await changeRoles({
      ctx: leader,
      input: { projectId, personId: memberId, roles: ["CA", "TE"] },
    })
  }
}

// Brings a product design project from an open P1 to a submitted P7, and gives
// final approval when `giveFinalApproval` is true. Safe to run again.
async function advanceProject(
  database: Database,
  idOf: IdOf,
  {
    projectId,
    requestId,
    name,
    leader,
    member,
    lecturer,
    giveFinalApproval,
  }: {
    projectId: string
    requestId: string
    name: string
    leader: ActionContext
    member: ActionContext
    lecturer: ActionContext
    giveFinalApproval: boolean
  }
): Promise<void> {
  const [current] = await database
    .select({ status: projects.status, serviceTrack: projects.serviceTrack })
    .from(projects)
    .where(eq(projects.id, projectId))

  if (current?.status !== "active" || current.serviceTrack !== "AC-PD") {
    return
  }

  await ensureMemberRoles(database, projectId, leader, member.actor)

  const leaderHeld = await rolesOn(database, leader.actor, projectId)
  const memberHeld = await rolesOn(database, member.actor, projectId)

  if (
    !(["PL", "DE", "AN"] as const).every((role) => leaderHeld.includes(role)) ||
    !(["CA", "TE"] as const).every((role) => memberHeld.includes(role)) ||
    !(await isConfirmedSupervisor(database, {
      projectId,
      personId: lecturer.actor,
    }))
  ) {
    return
  }

  const reached = await handInPhases(database, idOf, {
    requestId,
    name,
    serviceTrack: "AC-PD",
    leader: portfolioLead,
    team: [portfolioMember],
    supervisor: mensahBonsu,
    phases: completeProductPhases(portfolioLead, GRATER_DAYS),
  })

  if (!reached) {
    return
  }

  const at = { projectId, workbook: "02G" as const }
  const submittedAt = at9(P7_SUBMITTED)

  if (
    (await phaseStateOf(database, projectId, "02G")) === "open" &&
    (await phaseSubmissionsOf(database, projectId, "02G")).length === 0
  ) {
    await fillScreens(
      database,
      {
        projectId,
        requestId,
        records: [
          {
            by: portfolioLead,
            toolId: PARITY_INDEX,
            values: sampleParityValues({ all: true }),
          },
          ...shortChapters(name),
        ],
      },
      idOf
    )
    await startScreens(database, at, daysSince(P7_SUBMITTED), new Date())

    const chapterReviewTime = at9("2026-12-16")

    for (const id of CHAPTER_IDS) {
      const toolId = toolIdOf("02G", id)

      const box = () =>
        readChapterReview({ ctx: lecturer, input: { projectId, toolId } })

      const before = await box()

      if (
        before?.status === "drafting" &&
        !before.review &&
        before.isComplete
      ) {
        await handOverChapter({
          ctx: leader,
          input: { projectId, toolId },
          now: chapterReviewTime,
        })
      }

      const after = await box()

      if (after?.review === "waiting" && after.hash) {
        await approveChapter({
          ctx: lecturer,
          input: { projectId, toolId, hash: after.hash, seen: "waiting" },
          now: at9("2026-12-17"),
        })
      }
    }

    const signerFor = (role: SigningRole) =>
      role === "CA" || role === "TE" ? member : leader

    for (const role of ["PL", "DE", "CA"] as const) {
      const { version, signOffs, isComplete } = await readPhase({
        ctx: leader,
        input: at,
        now: submittedAt,
      })

      if (!isComplete) {
        return
      }

      if (
        signOffs.some(({ key, date }) => key.split("-").includes(role) && !date)
      ) {
        await signPhase({
          ctx: signerFor(role),
          input: { ...at, role, version, comment: "" },
          now: submittedAt,
        })
      }
    }

    await submitPhase({ ctx: leader, input: at, now: submittedAt })
  }

  if (!giveFinalApproval) {
    return
  }

  const { waitingId } = await readPhase({ ctx: lecturer, input: at })

  if (
    waitingId &&
    (await phaseSubmissionsOf(database, projectId, "02G")).length === 1
  ) {
    await approvePhase({
      ctx: lecturer,
      input: { ...at, submissionId: waitingId },
      now: at9(P7_APPROVED),
    })
  }
}

// The second project in Grater Portfolio Team 2026 with its team, its form and its
// invitations, saved together or not at all, so a run that fails leaves no half of it.
// Only once the first has its final approval, as Academy Free has room for one.
async function addWaitingProject(
  database: Database,
  {
    leader,
    memberId,
    supervisorId,
  }: Record<"memberId" | "supervisorId", string> & {
    leader: ActionContext
  }
): Promise<string | undefined> {
  const workspace = await graterWorkspace(database, leader)
  const groupId = await mechanicalGroup(database)

  if (
    !workspace ||
    !groupId ||
    (await whyNoNewProject(database, workspace)) !== undefined
  ) {
    return undefined
  }

  return database.transaction(async (transaction) => {
    const [added] = await transaction
      .insert(projects)
      .values({
        requestId: FOOT_PEDAL_PROJECT,
        name: waitingProject.name,
        serviceTrack: "AC-PD",
      })
      .onConflictDoNothing({ target: projects.requestId })
      .returning({ id: projects.id })

    if (!added) {
      return undefined
    }

    const projectId = added.id

    await transaction.insert(personProjectRoles).values([
      { projectId, personId: leader.actor, role: "PL" },
      { projectId, personId: leader.actor, role: "DE" },
      { projectId, personId: leader.actor, role: "AN" },
      { projectId, personId: memberId, role: "CA" },
      { projectId, personId: memberId, role: "TE" },
      { projectId, personId: supervisorId, role: "SUP" },
    ])
    await addWaitingForm(transaction, {
      projectId,
      workspaceId: workspace.id,
      groupId,
      leaderId: leader.actor,
      memberId,
      supervisorId,
    })

    return projectId
  })
}

const askedAt = () => workingDaysBefore(waitingProject.askedDaysAgo, new Date())

// Its form and its two answered invitations.
async function addWaitingForm(
  transaction: Transaction,
  {
    projectId,
    workspaceId,
    groupId,
    leaderId,
    memberId,
    supervisorId,
  }: Record<
    | "projectId"
    | "workspaceId"
    | "groupId"
    | "leaderId"
    | "memberId"
    | "supervisorId",
    string
  >
) {
  const asked = askedAt()

  const invited = {
    projectId,
    invitedBy: leaderId,
    lastSentBy: leaderId,
    status: "accepted" as const,
  }

  await transaction.insert(projectDetails).values({
    ...waitingProject.details,
    projectId,
    workspaceId,
    researchFirst: false,
    teamKind: "university_course",
    groupId,
  })
  await transaction.insert(projectInvitations).values([
    {
      ...invited,
      name: portfolioMember.name,
      email: portfolioMember.email,
      kind: "student",
      roles: ["CA", "TE"],
      answeredBy: memberId,
      answeredAt: sql`now()`,
    },
    {
      ...invited,
      name: waitingProject.supervisor.name,
      email: waitingProject.supervisor.email,
      kind: "supervisor",
      title: waitingProject.supervisor.title,
      invitedAt: asked,
      lastSentAt: asked,
      answeredBy: supervisorId,
      answeredAt: asked,
    },
  ])
}

async function graterWorkspace(database: Database, leader: ActionContext) {
  const [workspace] = await database
    .select()
    .from(workspaces)
    .where(
      and(
        eq(workspaces.name, GRATER_WORKSPACE),
        eq(workspaces.createdBy, leader.actor)
      )
    )
    .limit(1)

  return workspace
}

async function mechanicalGroup(
  database: Database
): Promise<string | undefined> {
  const { university, department } = seededGroups.knustMechanical.group

  const [group] = await database
    .select({ id: supervisorGroups.id })
    .from(supervisorGroups)
    .where(
      and(
        eq(supervisorGroups.university, university),
        eq(supervisorGroups.department, department)
      )
    )

  return group?.id
}

// The waiting project with everything it needs before its phases. Each part is added on
// any run that finds it missing, so a run that failed half way is finished by the next.
export async function ensureWaitingProject(
  database: Database,
  idOf: IdOf,
  leader: ActionContext
): Promise<string | undefined> {
  const [existing] = await database
    .select({ id: projects.id, name: projects.name })
    .from(projects)
    .where(eq(projects.requestId, FOOT_PEDAL_PROJECT))

  // Somebody's own project with this ID.
  if (existing && existing.name !== waitingProject.name) {
    return undefined
  }

  const memberId = await idOf(portfolioMember.email)
  const supervisorId = await idOf(mensahBonsu.email)

  const projectId =
    existing?.id ??
    (await addWaitingProject(database, { leader, memberId, supervisorId }))

  if (!projectId) {
    return undefined
  }

  const [details] = await database
    .select({ groupId: projectDetails.groupId })
    .from(projectDetails)
    .where(eq(projectDetails.projectId, projectId))

  const groupId = details ? details.groupId : await mechanicalGroup(database)

  if (!groupId) {
    return undefined
  }

  // Left without its form by a run of before these were saved together.
  if (!details) {
    const workspace = await graterWorkspace(database, leader)

    if (!workspace) {
      return undefined
    }

    await database.transaction((transaction) =>
      addWaitingForm(transaction, {
        projectId,
        workspaceId: workspace.id,
        groupId,
        leaderId: leader.actor,
        memberId,
        supervisorId,
      })
    )
  }

  const [request] = await database
    .select({ id: supervisorRequests.id })
    .from(supervisorRequests)
    .where(eq(supervisorRequests.projectId, projectId))
    .limit(1)

  if (!request) {
    await askForSupervisor({
      ctx: leader,
      input: {
        name: waitingProject.supervisor.name,
        email: waitingProject.supervisor.email,
        phone: waitingProject.supervisor.phone,
        projectId,
        teamKind: "university_course",
        groupId,
      },
      now: askedAt(),
    })
  }

  await addCalendar(database, projectId, waitingProject, { idOf })
  await agreeFirstCalendar(database, projectId, waitingProject, { idOf })

  return projectId
}

// Seeds the two projects of Grater Portfolio Team 2026 one after the other on
// Academy Free: Cassava Grater with Safety Guard (final approval given) and
// Cassava Grater with Foot Pedal (P7 waiting for final approval).
export async function seedFinalApproval(
  database: Database,
  idOf: IdOf
): Promise<void> {
  const first = await sampleProject(database, FINISHED_PROJECT)

  if (!first) {
    return
  }

  const as = async ({ email }: { email: string }): Promise<ActionContext> => ({
    database,
    actor: await idOf(email),
    transport: createFakeTransport(),
  })

  const leader = await as(portfolioLead)
  const member = await as(portfolioMember)
  const lecturer = await as(mensahBonsu)

  // The final approval waits for the closing fee.
  await seedPaidFee(database, {
    projectId: first.id,
    payer: leader.actor,
    paidAt: at9(FEE_PAID),
  })
  await advanceProject(database, idOf, {
    projectId: first.id,
    requestId: FINISHED_PROJECT,
    name: first.name,
    leader,
    member,
    lecturer,
    giveFinalApproval: true,
  })

  const [afterFirst] = await database
    .select({ status: projects.status })
    .from(projects)
    .where(eq(projects.id, first.id))

  if (afterFirst?.status !== "completed") {
    return
  }

  await seedPortfolio(database, { projectId: first.id, leader, lecturer })

  const secondId = await ensureWaitingProject(database, idOf, leader)

  if (!secondId) {
    return
  }

  await seedPaidFee(database, {
    projectId: secondId,
    payer: member.actor,
    paidAt: at9(FEE_PAID),
  })
  await advanceProject(database, idOf, {
    projectId: secondId,
    requestId: FOOT_PEDAL_PROJECT,
    name: waitingProject.name,
    leader,
    member,
    lecturer,
    giveFinalApproval: false,
  })
}
