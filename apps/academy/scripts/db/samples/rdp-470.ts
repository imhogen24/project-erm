import { createFakeTransport } from "@imhogen/engine/email"
import { withoutInherited } from "@imhogen/engine/records/inherited"
import { currentRecordId } from "@imhogen/engine/records/screen"
import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import {
  phaseChangeRequests,
  projectClients,
  projectInvitations,
  projectPhases,
  toolRecords,
} from "@/db/schema"
import { DESIGN_BRIEF } from "@/lib/tool-id"
import { inviteClient } from "@/server/clients/invite-client"
import { askForChange } from "@/server/phases/ask-change"
import { approveChange } from "@/server/phases/decide-change"
import { saveScreen } from "@/server/phases/save-screen"
import { acceptInvitation } from "@/server/projects/answer-invitation"

import { handInPhases } from "../hand-in-phases"
import { completeProductPhases } from "../peeler-answers"
import {
  atKnust,
  mensahBonsu,
  type SeedPerson,
  type SeedProject,
} from "../seed-data"
import { daysSince } from "../seed-product-phases"
import {
  sampleProject,
  workingDaysBefore,
  type IdOf,
} from "../seed-supervisors"
import type { Sample } from "./sample"

// A Studio AI product design project with P1 and P2 approved, P3 open, and a
// change approved on P1 (whose draft now says >=180 kg/hr and is not submitted).
// One client has accepted and one client invitation waits; neither has set up a
// student or lecturer account.

export const CLIENT_PORTAL_PROJECT = "IGA-2026-470"

export const CLIENT_PORTAL_WORKSPACE = "Grater Client Studio 2026"

export const akuaBoateng: SeedPerson = {
  name: "Akua Boateng",
  email: "client.lead@university.example",
  details: atKnust("student", "+233 24 470 4701"),
}

export const abenaOsei: SeedPerson = {
  name: "Abena Osei",
  email: "client.member@university.example",
  details: atKnust("student", "+233 24 470 4702"),
}

// Another sample (RDP-445) has a Yaw Darko already.
export const kwabenaDarko: SeedPerson = {
  name: "Kwabena Darko",
  email: "client.viewer@example.com",
}

export const esiQuaye: SeedPerson = {
  name: "Esi Quaye",
  email: "client.waiting@example.com",
}

const project: SeedProject = {
  requestId: CLIENT_PORTAL_PROJECT,
  name: "Cassava Grater for Akuafo Foods",
  serviceTrack: "AC-PD",
  workspace: CLIENT_PORTAL_WORKSPACE,
  team: [
    { person: akuaBoateng, role: "PL" },
    { person: abenaOsei, role: "CA" },
  ],
  leaderAlso: ["DE", "AN"],
  details: {
    problemStatement:
      "Akuafo Foods grates cassava on an ageing drum whose throughput drops below 150 kg/hr during peak runs. Design a hygienic stainless-steel grater that reaches 150 kg/hr with simple drum cleaning.",
    academicLevel: "final_year_capstone",
    defenceDate: "2027-04-28",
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
  calendarDaysAgo: daysSince("2026-12-16"),
  askedDaysAgo: daysSince("2026-12-14"),
}

async function seedClientPortal(database: Database, idOf: IdOf): Promise<void> {
  const found = await sampleProject(database, CLIENT_PORTAL_PROJECT)

  if (!found || found.status !== "active") {
    return
  }

  const projectId = found.id
  const today = new Date()

  // Approve P1 and P2 as version 1, which opens P3.
  const firstTwo = completeProductPhases(akuaBoateng, {
    "02A": [10, 9],
    "02B": [7, 6],
    "02C": [5, 4],
    "02D": [4, 3],
    "02E": [3, 2],
    "02F": [2, 1],
  }).slice(0, 2)

  await handInPhases(database, idOf, {
    requestId: CLIENT_PORTAL_PROJECT,
    serviceTrack: "AC-PD",
    leader: akuaBoateng,
    supervisor: mensahBonsu,
    phases: firstTwo,
  })

  const as = async ({ email }: SeedPerson) => ({
    database,
    actor: await idOf(email),
    transport: createFakeTransport(),
  })

  const leader = await as(akuaBoateng)
  const lecturer = await as(mensahBonsu)

  // Reopen P1 for a change and save >=180 kg/hr in its draft, without submitting.
  const existingChanges = await database
    .select({ id: phaseChangeRequests.id })
    .from(phaseChangeRequests)
    .where(eq(phaseChangeRequests.projectId, projectId))
    .limit(1)

  const [firstPhase] = await database
    .select({ state: projectPhases.state })
    .from(projectPhases)
    .where(
      and(
        eq(projectPhases.projectId, projectId),
        eq(projectPhases.workbook, "02A")
      )
    )

  if (existingChanges.length === 0 && firstPhase?.state === "approved") {
    await askForChange({
      ctx: leader,
      input: {
        projectId,
        workbook: "02A",
        reason:
          "Akuafo Foods asked to raise throughput to 180 kg/hr for peak shifts.",
        screens: [DESIGN_BRIEF],
        affectedIds: "DS-014",
      },
      now: workingDaysBefore(4, today),
    })

    const [createdRequest] = await database
      .select({ id: phaseChangeRequests.id })
      .from(phaseChangeRequests)
      .where(eq(phaseChangeRequests.projectId, projectId))
      .limit(1)

    await approveChange({
      ctx: lecturer,
      input: { projectId, requestId: createdRequest!.id },
      now: workingDaysBefore(3, today),
    })

    const recordId = await currentRecordId(database, projectId, DESIGN_BRIEF)

    const [record] = recordId
      ? await database
          .select({
            updatedAt: toolRecords.updatedAt,
            payload: toolRecords.payload,
          })
          .from(toolRecords)
          .where(eq(toolRecords.id, recordId))
      : []

    const currentObjective = String(record?.payload?.primaryObjective ?? "")

    await saveScreen({
      ctx: leader,
      input: {
        projectId,
        toolId: DESIGN_BRIEF,
        values: {
          ...withoutInherited(DESIGN_BRIEF, record?.payload ?? {}),
          primaryObjective: currentObjective.replace(
            ">=150 kg/hr",
            ">=180 kg/hr"
          ),
        },
        expectedUpdatedAt: record?.updatedAt,
      },
    })
  }

  // Invite Kwabena Darko as client and have him accept.
  const viewerId = await idOf(kwabenaDarko.email)

  const [viewerRow] = await database
    .select({ id: projectClients.id })
    .from(projectClients)
    .where(
      and(
        eq(projectClients.projectId, projectId),
        eq(projectClients.personId, viewerId)
      )
    )
    .limit(1)

  const [viewerInvite] = await database
    .select({ id: projectInvitations.id, status: projectInvitations.status })
    .from(projectInvitations)
    .where(
      and(
        eq(projectInvitations.projectId, projectId),
        eq(projectInvitations.email, kwabenaDarko.email.toLowerCase()),
        eq(projectInvitations.kind, "client")
      )
    )
    .limit(1)

  if (!viewerRow && !viewerInvite) {
    await inviteClient({
      ctx: leader,
      input: {
        projectId,
        name: kwabenaDarko.name,
        email: kwabenaDarko.email,
      },
      now: workingDaysBefore(5, today),
    })

    const [invited] = await database
      .select({ id: projectInvitations.id })
      .from(projectInvitations)
      .where(
        and(
          eq(projectInvitations.projectId, projectId),
          eq(projectInvitations.email, kwabenaDarko.email.toLowerCase()),
          eq(projectInvitations.status, "pending")
        )
      )
      .limit(1)

    if (invited) {
      await acceptInvitation({
        ctx: await as(kwabenaDarko),
        input: { invitationId: invited.id },
        now: workingDaysBefore(4, today),
      })
    }
  }

  // Invite Esi Quaye as a waiting client.
  const [waitingInvite] = await database
    .select({ id: projectInvitations.id })
    .from(projectInvitations)
    .where(
      and(
        eq(projectInvitations.projectId, projectId),
        eq(projectInvitations.email, esiQuaye.email.toLowerCase()),
        eq(projectInvitations.kind, "client")
      )
    )
    .limit(1)

  if (!waitingInvite) {
    await inviteClient({
      ctx: leader,
      input: {
        projectId,
        name: esiQuaye.name,
        email: esiQuaye.email,
      },
      now: workingDaysBefore(2, today),
    })
  }
}

export const clientPortalSample: Sample = {
  people: [akuaBoateng, abenaOsei, kwabenaDarko, esiQuaye],
  workspaces: [
    {
      name: CLIENT_PORTAL_WORKSPACE,
      plan: "studio_ai",
      owner: akuaBoateng,
      members: [abenaOsei],
    },
  ],
  project,
  more: seedClientPortal,
  previews: [
    {
      screen: "Team page: box Clients on Studio AI (RDP-470)",
      loginAs: akuaBoateng.email,
      path: "/projects/<the id of Cassava Grater for Akuafo Foods>/team",
      expect:
        "After Observers is the box Clients with Kwabena Darko (Accepted, client.viewer@example.com, Remove) and Esi Quaye (Pending, client.waiting@example.com, Send again and Withdraw), and Invite client under the rows. Check light, dark, keyboard alone, and 375px.",
    },
    {
      screen: "Waiting client invitation without set-up (RDP-470)",
      loginAs: esiQuaye.email,
      path: "/",
      expect:
        'Signing in leads straight to /invitations without "Set up your account". The tile for Cassava Grater for Akuafo Foods says "As a client". The menu has Invitations (1) and no Your projects. Accept opens the client project page.',
    },
    {
      screen: "Shared with me and client project page (RDP-470)",
      loginAs: kwabenaDarko.email,
      path: "/shared",
      expect:
        'Signing in leads to Shared with me with one tile for Cassava Grater for Akuafo Foods saying "2 of 7 phases approved" and the link "Set up a student or lecturer account" at the foot. The menu has Shared with me and no Your projects or Inbox. Opening the tile shows Project (leader Akua Boateng, supervisor Dr. K. Mensah-Bonsu) and Phases with P1 and P2 Approved, version 1, and P3 to P7 Not approved yet — nothing says P1 is open for a change.',
    },
  ],
}
