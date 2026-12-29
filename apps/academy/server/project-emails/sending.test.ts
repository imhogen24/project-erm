import {
  createFakeTransport,
  type EmailMessage,
  type Transport,
} from "@imhogen/engine/email"
import { eq, like } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { auditLog, emailLog, people, projectEmails } from "@/db/schema"
import type { EmailValues } from "@/lib/project-emails/rules"
import { emailPath } from "@/lib/project-paths"
import { refused } from "@/server/phases/testing"

import { emailKey, sendProjectEmail } from "./send-email"
import {
  createEmailWorld,
  failing,
  minutesAfter,
  type EmailTeam,
} from "./testing"

vi.setConfig({ testTimeout: 40_000 })

const world = createEmailWorld()

const { database, begin, as, create, save, complete, send, again, rowOf } =
  world

const SENT_ALREADY = "This email was sent already."

const DAY = 24 * 60

let team: EmailTeam

beforeEach(async () => {
  team = await begin()
})

afterAll(async () => {
  await database.pool.end()
})

// Keeps the key of each email beside what it got.
function recording() {
  const got: { message: EmailMessage; key: string }[] = []

  const transport: Transport = {
    name: "recording",
    send: async (message, { idempotencyKey }) => {
      got.push({ message, key: idempotencyKey })

      return { id: `message-${got.length}` }
    },
  }

  return { got, transport }
}

const logOf = async (emailId: string) =>
  (
    await database
      .select()
      .from(emailLog)
      .where(eq(emailLog.key, emailKey(emailId)))
  )[0]

// The process stopped after it had stored the email: before it was handed over, or with
// its line in the email log at `logged`.
async function cutOff(logged?: "queued" | "sent") {
  const emailId = await complete(team)

  await send(team, team.kwaku, emailId, { transport: failing })
  await database
    .update(projectEmails)
    .set({ state: "sending" })
    .where(eq(projectEmails.id, emailId))

  await (logged
    ? database
        .update(emailLog)
        .set({ status: logged })
        .where(eq(emailLog.key, emailKey(emailId)))
    : database.delete(emailLog).where(eq(emailLog.key, emailKey(emailId))))

  return emailId
}

describe("sending an email", () => {
  it("gives the provider one email with its copies, its reply-to and the text", async () => {
    const emailId = await complete(team)
    const { got, transport } = recording()

    expect(await send(team, team.kwaku, emailId, { transport })).toBe("sent")
    expect(got).toHaveLength(1)
    expect(got[0]!.key).toBe(`project-email-${emailId}`)

    const { requestId, name } = (await database.query.projects.findFirst({
      where: (project, { eq: is }) => is(project.id, team.id),
    }))!

    const senderLine = `Sent by Kwaku Boateng for the student project ${name} (${requestId}) with IMHOGEN Academy.`
    const replyLine = "Replies go to student.lead@university.example."

    expect(got[0]!.message).toMatchObject({
      to: "sales@boakye-metal.example",
      cc: ["lab@university.example"],
      replyTo: "student.lead@university.example",
      subject: "Request for a quotation: drum shaft",
      text: `Dear Mr. Kwame Boakye,\n\nWe are a student project team from Mechanical, KNUST <b>.\n\nKwaku Boateng\n\n${senderLine}\n${replyLine}`,
    })
    expect(got[0]!.message.html).toContain("KNUST &lt;b&gt;.<br><br>Kwaku")
    expect(got[0]!.message.html).not.toContain("<b>")

    expect(await rowOf(emailId)).toMatchObject({
      state: "sent",
      senderLine,
      replyLine,
      senderId: team.kwaku,
    })
    expect((await rowOf(emailId)).sentAt).not.toBeNull()
  })

  it("tells the others in the bell and logs that it was sent, once", async () => {
    const emailId = await complete(team)

    await send(team, team.kwaku, emailId)

    const line = {
      kind: "email_sent",
      title: "Email sent: Request for a quotation: drum shaft",
      text: null,
      path: emailPath(team.id, emailId),
    }

    expect(await world.bellOf(team.esi)).toEqual([line])
    expect(await world.bellOf(team.lecturer)).toEqual([line])

    for (const actor of [team.kwaku, team.helper, team.mentor, team.observer]) {
      expect(await world.bellOf(actor)).toEqual([])
    }

    const audited = await database
      .select()
      .from(auditLog)
      .where(like(auditLog.field, `emails.${emailId}%`))

    expect(audited.filter(({ newValue }) => newValue === "sent")).toHaveLength(
      1
    )
    expect(JSON.stringify(audited)).not.toMatch(
      /boakye|lab@|student\.lead|drum/i
    )
  })

  it("sends one when Send is pressed twice at the same moment", async () => {
    const emailId = await complete(team)
    const transport = createFakeTransport()

    const results = await Promise.allSettled([
      send(team, team.kwaku, emailId, { transport }),
      send(team, team.kwaku, emailId, { transport }),
    ])

    expect(
      results.map((result) =>
        result.status === "fulfilled" ? result.value : result.reason.message
      )
    ).toEqual(expect.arrayContaining(["sent", SENT_ALREADY]))
    expect(transport.sent).toHaveLength(1)
  })

  it("is the leader's alone", async () => {
    const emailId = await complete(team)

    expect(await refused(send(team, team.esi, emailId))).toBe(
      "Only the Project Lead can send emails."
    )

    for (const actor of [
      team.lecturer,
      team.helper,
      team.mentor,
      team.observer,
    ]) {
      expect(await refused(send(team, actor, emailId))).toBe(
        "Only the team can do this."
      )
    }

    expect((await rowOf(emailId)).state).toBe("draft")
  })

  it("refuses a copy the leader has not seen", async () => {
    const emailId = await complete(team)
    const { savedAt } = await rowOf(emailId)

    await save(team, team.esi, emailId, { subject: "Something else" })
    expect(
      await refused(
        sendProjectEmail({
          ctx: as(team.kwaku),
          input: { projectId: team.id, emailId, expectedSavedAt: savedAt },
        })
      )
    ).toBe("Someone else changed this email. Reload to see it.")
  })

  it.each<[Partial<EmailValues>, string]>([
    [{ recipientName: "" }, "Recipient name is required."],
    [{ recipientEmail: "" }, "Email is required."],
    [{ subject: " " }, "Subject is required."],
    [{ message: "" }, "Message is required."],
    [{ recipientEmail: "sales" }, "Enter a full email address."],
    [{ copiesTo: "a@x.example\nb" }, "Line 2 is not a full email address."],
    [
      {
        copiesTo:
          ["a", "b", "c", "d", "e", "f"].join("@x.example\n") + "@x.example",
      },
      "At most 5 copies.",
    ],
    [{ message: "On [Date]" }, "Replace [Date] in the message."],
    [{ subject: "Visit [Place]" }, "Replace [Place] in the subject."],
  ])("refuses %j", async (values, message) => {
    const emailId = await complete(team, values)

    expect(await refused(send(team, team.kwaku, emailId))).toBe(message)
    expect((await rowOf(emailId)).state).toBe("draft")
    expect(await logOf(emailId)).toBeUndefined()
  })

  it("needs a confirmed supervisor at that moment", async () => {
    const emailId = await complete(team)

    await world.unconfirm(team)
    expect(await refused(send(team, team.kwaku, emailId))).toBe(
      "Emails can be sent once the project has a confirmed supervisor."
    )
  })

  it("refuses the 11th of a day over all projects, and counts again the next day", async () => {
    const other = await world.start(team.kwaku, team.workspace)

    const sent = await complete(team)

    await send(team, team.kwaku, sent)

    // Nine more of the other project, copied from the one that was sent.
    const row = await rowOf(sent)

    await database.insert(projectEmails).values(
      Array.from({ length: 9 }, () => ({
        ...row,
        id: crypto.randomUUID(),
        dialogId: crypto.randomUUID(),
        projectId: other,
      }))
    )

    const eleventh = await complete(team)

    expect(await refused(send(team, team.kwaku, eleventh))).toBe(
      "You have sent 10 emails today. Try again tomorrow."
    )
    // NOW is 09:00 in UTC, so the day ends 15 hours later.
    expect(
      await refused(
        send(team, team.kwaku, eleventh, { now: minutesAfter(15 * 60 - 1) })
      )
    ).toContain("You have sent 10")
    expect(
      await send(team, team.kwaku, eleventh, { now: minutesAfter(15 * 60) })
    ).toBe("sent")
  })
})

describe("an email that was not sent", () => {
  it("is sent again with the same content and the same key", async () => {
    const emailId = await complete(team)
    const first: string[] = []

    const refusing: Transport = {
      name: "refusing",
      send: async (message, { idempotencyKey }) => {
        first.push(JSON.stringify([message, idempotencyKey]))

        throw new Error("Refused")
      },
    }

    expect(await send(team, team.kwaku, emailId, { transport: refusing })).toBe(
      "not_sent"
    )
    expect(await world.read(team, team.kwaku, emailId)).toMatchObject({
      state: "not_sent",
      mayTryAgain: true,
    })
    expect(await world.read(team, team.esi, emailId)).toMatchObject({
      mayTryAgain: false,
    })
    expect(await world.bellOf(team.esi)).toEqual([])
    expect(await refused(save(team, team.esi, emailId))).toBe(SENT_ALREADY)
    expect(await refused(world.remove(team, team.esi, emailId))).toBe(
      SENT_ALREADY
    )

    // What is stored goes out, whatever changed since.
    await database
      .update(people)
      .set({ name: "Kwaku Renamed", email: "renamed@university.example" })
      .where(eq(people.id, team.kwaku))

    const { got, transport } = recording()

    expect(
      await again(team, team.kwaku, emailId, {
        transport,
        now: minutesAfter(1),
      })
    ).toBe("sent")
    expect(
      got.map(({ message, key }) => JSON.stringify([message, key]))
    ).toEqual(first)
    expect(await world.bellOf(team.esi)).toHaveLength(1)
    expect(await refused(again(team, team.kwaku, emailId))).toBe(SENT_ALREADY)
  })

  it("can be tried by the leader alone, and for 24 hours", async () => {
    const emailId = await complete(team)

    await send(team, team.kwaku, emailId, { transport: failing })
    expect(await refused(again(team, team.esi, emailId))).toBe(
      "Only the Project Lead can send emails."
    )
    expect(
      await world.read(team, team.kwaku, emailId, minutesAfter(DAY))
    ).toMatchObject({ state: "not_sent", mayTryAgain: false })
    expect(
      await refused(
        again(team, team.kwaku, emailId, { now: minutesAfter(DAY) })
      )
    ).toBe("An email can be tried again for 24 hours only.")

    // A later try does not start the 24 hours again.
    expect(
      await again(team, team.kwaku, emailId, {
        transport: failing,
        now: minutesAfter(DAY - 1),
      })
    ).toBe("not_sent")
    expect(
      await refused(
        again(team, team.kwaku, emailId, { now: minutesAfter(DAY) })
      )
    ).toContain("24 hours")
  })

  it("is left alone while it is being sent", async () => {
    const emailId = await cutOff("queued")

    expect(
      await refused(again(team, team.kwaku, emailId, { now: minutesAfter(10) }))
    ).toBe("This email is being sent. Reload in a few minutes.")
    expect(await world.read(team, team.kwaku, emailId)).toMatchObject({
      state: "sending",
      mayTryAgain: false,
    })
  })

  it.each([undefined, "queued"] as const)(
    "goes out after it was cut off with the log at %s",
    async (logged) => {
      const emailId = await cutOff(logged)
      const { got, transport } = recording()
      const now = minutesAfter(11)

      expect(await world.read(team, team.kwaku, emailId, now)).toMatchObject({
        state: "not_sent",
        mayTryAgain: true,
      })
      expect(await again(team, team.kwaku, emailId, { transport, now })).toBe(
        "sent"
      )
      expect(got.map(({ key }) => key)).toEqual([emailKey(emailId)])
      expect(await logOf(emailId)).toMatchObject({ status: "sent" })
    }
  )

  it("becomes Sent, and never goes out twice, when the log says it was sent", async () => {
    const emailId = await cutOff("sent")
    const { got, transport } = recording()

    expect(
      await again(team, team.kwaku, emailId, {
        transport,
        now: minutesAfter(11),
      })
    ).toBe("sent")
    expect(got).toEqual([])
    expect((await rowOf(emailId)).state).toBe("sent")
    expect(await world.bellOf(team.esi)).toHaveLength(1)
  })
})

describe("the database", () => {
  const change = (emailId: string, set: string) =>
    refused(
      database.pool.query(
        `UPDATE project_emails SET ${set} WHERE id = '${emailId}'`
      )
    )

  it.each(["not_sent", "sent"] as const)(
    "keeps the content of an email that is %s",
    async (state) => {
      const emailId = await complete(team)

      await send(
        team,
        team.kwaku,
        emailId,
        state === "sent" ? {} : { transport: failing }
      )
      expect((await rowOf(emailId)).state).toBe(state)

      for (const set of [
        "message = 'x'",
        "sent_message = 'x'",
        "sent_subject = 'x'",
        "sender_line = 'x'",
        "reply_to = 'x@x.example'",
        "sent_copies = '[]'",
        "recipient_email = 'x@x.example'",
        "first_tried_at = now()",
      ]) {
        expect(await change(emailId, set)).toBe(
          "an email that was sent cannot be changed"
        )
      }

      expect(
        await refused(
          database.pool.query(
            `DELETE FROM project_emails WHERE id = '${emailId}'`
          )
        )
      ).toBe("an email that was sent cannot be deleted")
    }
  )

  it("changes nothing of one that is sent", async () => {
    const emailId = await complete(team)

    await send(team, team.kwaku, emailId)
    expect(await change(emailId, "last_tried_at = now()")).toBe(
      "an email that was sent cannot be changed"
    )
    expect(await change(emailId, "state = 'not_sent', sent_at = null")).toBe(
      "an email that was sent cannot be changed"
    )
  })

  it("refuses an email on its way without what goes out", async () => {
    const emailId = await create(team, team.kwaku)

    expect(await change(emailId, "state = 'sending'")).toContain(
      "project_emails_stored"
    )
  })
})
