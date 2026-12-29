import { createFakeTransport, type Transport } from "@imhogen/engine/email"
import { and, eq } from "drizzle-orm"

import {
  personProjectRoles,
  projectEmails,
  supervisorRequests,
  type Role,
} from "@/db/schema"
import type { EmailValues } from "@/lib/project-emails/rules"
import { createWorld, NOW } from "@/server/projects/testing"

import { listEmails, readEmail } from "./read-emails"
import { sendProjectEmail, tryEmailAgain } from "./send-email"
import { createEmail, deleteEmail, saveEmail } from "./write-email"

export const COMPLETE: EmailValues = {
  recipientName: "Mr. Kwame Boakye",
  organisation: "Boakye Metal Works",
  recipientEmail: "Sales@boakye-metal.example",
  copiesTo: "Lab@university.example\n\nlab@university.example",
  subject: "Request for a quotation: drum shaft",
  message: "Dear [Recipient name],\n\nWe are [Our team] <b>.\n\n[Sender name]",
}

export const minutesAfter = (minutes: number, from = NOW) =>
  new Date(from.getTime() + minutes * 60_000)

export const failing: Transport = {
  name: "failing",
  send: async () => {
    throw new Error("The provider is down")
  },
}

// A project on Capstone Pro that Kwaku leads, with Esi, a confirmed lecturer, and people
// who only follow it.
export function createEmailWorld() {
  const world = createWorld()
  const { database } = world

  const joinAs = (projectId: string, personId: string, role: Role) =>
    database.insert(personProjectRoles).values({ projectId, personId, role })

  const begin = world.once(async () => {
    const people = await world.setUp()

    await world.setWorkspace(people.workspace, { plan: "capstone_pro" })

    const id = await world.start(people.kwaku, people.workspace)

    await world.join(id, people.kwaku, people.esi)
    await world.makeReady(id, people.kwaku, people.lecturer)

    const helper = await world.addPerson("Dr. Yaw Boadu", "co@x.example")
    const mentor = await world.addPerson("Ato Mentor", "mentor@x.example")
    const observer = await world.addPerson("Aba Observer", "observer@x.example")

    await joinAs(id, helper, "CoSupervisor")
    await joinAs(id, mentor, "Mentor")
    await joinAs(id, observer, "Observer")
    await world.quiet()

    return { ...people, id, helper, mentor, observer }
  })

  type Team = Awaited<ReturnType<typeof begin>>

  type At = Pick<Team, "id">

  const as = (actor: string, transport: Transport = createFakeTransport()) => ({
    database,
    actor,
    transport,
  })

  const create = async (team: At, actor: string, template = "quotation") =>
    (
      await createEmail({
        ctx: as(actor),
        input: {
          projectId: team.id,
          dialogId: crypto.randomUUID(),
          template,
        },
        now: NOW,
      })
    ).id

  const rowOf = async (emailId: string) =>
    (
      await database
        .select()
        .from(projectEmails)
        .where(eq(projectEmails.id, emailId))
    )[0]!

  // Over the newest copy, unless the test names an older one.
  const save = async (
    team: At,
    actor: string,
    emailId: string,
    values: Partial<EmailValues> = {},
    expectedSavedAt?: Date
  ) =>
    saveEmail({
      ctx: as(actor),
      input: {
        projectId: team.id,
        emailId,
        values: { ...COMPLETE, ...values },
        picks: [],
        expectedSavedAt: expectedSavedAt ?? (await rowOf(emailId)).savedAt,
      },
      now: NOW,
    })

  // A draft that can be sent.
  async function complete(
    team: Team,
    values: Partial<EmailValues> = {}
  ): Promise<string> {
    const emailId = await create(team, team.kwaku)

    await save(team, team.kwaku, emailId, values)

    return emailId
  }

  const send = async (
    team: At,
    actor: string,
    emailId: string,
    { transport, now = NOW }: { transport?: Transport; now?: Date } = {}
  ) =>
    sendProjectEmail({
      ctx: as(actor, transport),
      input: {
        projectId: team.id,
        emailId,
        expectedSavedAt: (await rowOf(emailId)).savedAt,
      },
      now,
    })

  const again = (
    team: At,
    actor: string,
    emailId: string,
    { transport, now = NOW }: { transport?: Transport; now?: Date } = {}
  ) =>
    tryEmailAgain({
      ctx: as(actor, transport),
      input: { projectId: team.id, emailId },
      now,
    })

  const remove = (team: At, actor: string, emailId: string) =>
    deleteEmail({
      ctx: as(actor),
      input: { projectId: team.id, emailId },
    })

  const read = (team: At, actor: string, emailId: string, now = NOW) =>
    readEmail({
      ctx: as(actor),
      input: { projectId: team.id, emailId },
      now,
    })

  const list = (team: At, actor: string, now = NOW) =>
    listEmails({ ctx: as(actor), input: { projectId: team.id }, now })

  const unconfirm = (team: At) =>
    database
      .update(supervisorRequests)
      .set({ status: "refused", reason: "Not a lecturer" })
      .where(
        and(
          eq(supervisorRequests.projectId, team.id),
          eq(supervisorRequests.status, "confirmed")
        )
      )

  return {
    ...world,
    begin,
    as,
    create,
    rowOf,
    save,
    complete,
    send,
    again,
    remove,
    read,
    list,
    unconfirm,
  }
}

export type EmailTeam = Awaited<
  ReturnType<ReturnType<typeof createEmailWorld>["begin"]>
>
