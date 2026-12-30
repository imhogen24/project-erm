import { addComment, listComments } from "@imhogen/engine/comments/comments"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { createFakeTransport } from "@imhogen/engine/email"
import { currentRecordId } from "@imhogen/engine/records/screen"
import { and, asc, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { projectInvitations } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import { CYCLE_PLAN, DESIGN_BRIEF, MASTER_SPEC } from "@/lib/tool-id"
import { sampleBrief } from "@/samples/brief"
import { sampleSpec } from "@/samples/spec"
import { acceptInvitation } from "@/server/projects/answer-invitation"
import { inviteCoSupervisor } from "@/server/projects/invite"

import {
  atKnust,
  firstPhase,
  mensahBonsu,
  type SeedPerson,
  type SeedScreens,
} from "../seed-data"
import {
  sampleProject,
  workingDaysBefore,
  type IdOf,
} from "../seed-supervisors"
import type { Sample } from "./sample"

// A team on Capstone Pro with a co-supervisor, whose open first phase has gaps for the
// completeness check. Its screens have the answers of IGA-2026-006 but for those.

const dzifaAmenu: SeedPerson = {
  name: "Dzifa Amenu",
  email: "check.lead@university.example",
  details: atKnust("student", "+233 27 462 4620"),
}

const kobinaEssel: SeedPerson = {
  name: "Kobina Essel",
  email: "check.second@university.example",
  details: atKnust("student", "+233 27 462 4621"),
}

const yawBoadu: SeedPerson = {
  name: "Dr. Yaw Boadu",
  email: "co.supervisor@university.example",
  details: atKnust("lecturer", "+233 50 462 4622"),
}

const requestId = "IGA-2026-462"

const workspace = "Cassava Slicer Team 2026"

const question = "Which unit does the workshop measure this in?"

// Without its Unit.
const withoutUnit = (row: JsonObject): JsonObject =>
  Object.fromEntries(Object.entries(row).filter(([key]) => key !== "unit"))

// The answers of these two screens in place of the sample's.
const withGaps = new Map<string, JsonObject>([
  [
    DESIGN_BRIEF,
    { ...sampleBrief, successCriteria: "", backgroundContext: "TBD" },
  ],
  // DS-004 is the fourth row.
  [
    MASTER_SPEC,
    {
      ...sampleSpec,
      specifications: tableOf(sampleSpec, "specifications").map((row, index) =>
        index === 3 ? withoutUnit(row) : row
      ),
    },
  ],
])

const records: SeedScreens["records"] = firstPhase(dzifaAmenu, kobinaEssel)
  .filter(({ toolId }) => toolId !== CYCLE_PLAN)
  .map(({ by, toolId, values, drawings }) => ({
    by,
    toolId,
    values: withGaps.get(toolId) ?? values,
    // The context diagram may stay empty, and does.
    ...(toolId !== DESIGN_BRIEF && { drawings }),
  }))

type At = { database: Database; projectId: string; idOf: IdOf }

// Invited and accepted through the app's own functions, once: somebody the leader removed
// by hand is not invited again.
async function joinCoSupervisor({ database, projectId, idOf }: At) {
  const now = workingDaysBefore(2, new Date())

  // Seeding never sends a real email.
  const as = async ({ email }: SeedPerson) => ({
    database,
    actor: await idOf(email),
    transport: createFakeTransport(),
  })

  const invitationNow = async () => {
    const [invitation] = await database
      .select()
      .from(projectInvitations)
      .where(
        and(
          eq(projectInvitations.projectId, projectId),
          eq(projectInvitations.email, yawBoadu.email)
        )
      )
      .orderBy(asc(projectInvitations.invitedAt))
      .limit(1)

    return invitation
  }

  if (!(await invitationNow())) {
    await inviteCoSupervisor({
      ctx: await as(dzifaAmenu),
      input: {
        projectId,
        name: yawBoadu.name,
        email: yawBoadu.email,
        title: "Senior Lecturer",
      },
      now,
    })
  }

  const invitation = await invitationNow()

  if (invitation?.status === "pending") {
    await acceptInvitation({
      ctx: await as(yawBoadu),
      input: { invitationId: invitation.id },
      now,
    })
  }
}

async function askOnRow({ database, projectId, idOf }: At) {
  const ctx = { database, actor: await idOf(yawBoadu.email) }
  const recordId = await currentRecordId(database, projectId, MASTER_SPEC)

  // Null for someone who is no longer on the project.
  const threads = recordId && (await listComments({ ctx, input: { recordId } }))

  if (!recordId || !threads || threads.some(({ body }) => body === question)) {
    return
  }

  await addComment({
    ctx,
    input: {
      recordId,
      body: question,
      row: { field: "specifications", key: "DS-004" },
    },
  })
}

export const checkedSlicer: Sample = {
  people: [dzifaAmenu, kobinaEssel, yawBoadu],
  workspaces: [
    {
      name: workspace,
      plan: "capstone_pro",
      owner: dzifaAmenu,
      members: [kobinaEssel],
    },
  ],
  project: {
    requestId,
    name: "Cassava Slicer with Guarded Blade",
    serviceTrack: "AC-PD",
    workspace,
    team: [
      { person: dzifaAmenu, role: "PL" },
      { person: kobinaEssel, role: "DE" },
    ],
    leaderAlso: ["AN"],
    details: {
      problemStatement:
        "Processors slice cassava for chips with an open blade, which cuts hands and gives uneven slices that dry badly. Design a slicer whose blade cannot be reached while it turns.",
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
  screens: [{ requestId, records }],
  async more(database, idOf) {
    const project = await sampleProject(database, requestId)

    if (project?.status !== "active") {
      return
    }

    const at = { database, projectId: project.id, idOf }

    await joinCoSupervisor(at)
    await askOnRow(at)
  },
  previews: [
    {
      screen: "Team with a co-supervisor (RDP-462)",
      loginAs: dzifaAmenu.email,
      path: "/projects",
      expect:
        'Open Cassava Slicer with Guarded Blade, then Team. The box Co-supervisors, between Supervisor and Observers, has Dr. Yaw Boadu with the email, Senior Lecturer, Accepted and the day, with Remove. Invite co-supervisor asks for Name, Email and Academic Title. A student\'s email, such as check.second@university.example, says "This person cannot supervise. Their email, phone or account matches a student in Academy." A new one is Pending, with Send again and Withdraw. As student.lead@university.example, whose workspace is on Academy Free, Team has no such box. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "Completeness check (RDP-462)",
      loginAs: dzifaAmenu.email,
      path: "/projects",
      expect:
        'Open Cassava Slicer with Guarded Blade, then Checks and sign-off of its first phase. Check completeness is beside Submit for review. "Missing answers, 3" has P1.1 Design Brief with Success Criteria, P1.6 Master Design Spec with "Master design specification, DS-004, Unit", and the cycle plan with no answer and the ring and word Not started. Worth a look has \'Background Context: says "TBD"\', "System boundary & context diagram: empty" and "Comment by Dr. Yaw Boadu on DS-004", whose link opens the comment on its row. Fill in the unit and open the page again: its row is gone, and the phase page counts one less. Reset the database afterwards.',
    },
    {
      screen: "A project, as its co-supervisor (RDP-462)",
      loginAs: yawBoadu.email,
      path: "/projects",
      expect:
        "Cassava Slicer with Guarded Blade, with Co-supervisor as the role. Every screen is text. Comments can be written, also on a row, and Minutes has New minutes. The menu has no Phases to review, and the phase page no Approve, no Send back and no Check completeness. Team has Leave.",
    },
  ],
}
