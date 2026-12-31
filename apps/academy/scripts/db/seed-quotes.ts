import { createFakeTransport } from "@imhogen/engine/email"
import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { appFeedback, notifications, projects } from "@/db/schema"
import { publishQuote } from "@/server/app-feedback/publish-quote"
import { sendFeedback } from "@/server/app-feedback/send-feedback"

import { portfolioLead } from "./samples/rdp-410"
import { ama, mensahBonsu } from "./seed-data"
import type { IdOf } from "./seed-supervisors"

const DAY_MS = 24 * 60 * 60 * 1000

// Two published quotes, for a local database alone, so /feedback is there to look at. The
// team of the first shares its portfolio page. The live app gets no sample data, and every
// quote there is a real one.
const samples = [
  {
    formId: "0b5d8f4e-5a18-4a51-9d51-000000000519",
    writer: portfolioLead,
    project: "IGA-2026-410",
    role: "student",
    rating: "5",
    worksWell:
      "We changed the guard once, on paper. Nobody had to cut steel twice.",
    daysAgo: 2,
  },
  {
    formId: "0b5d8f4e-5a18-4a51-9d51-000000000520",
    writer: mensahBonsu,
    project: "IGA-2026-001",
    role: "supervisor",
    rating: "4",
    worksWell:
      "I see which teams wait for me, the longest first. I read what passed and what did not, and approve from my phone between two lectures.",
    daysAgo: 4,
  },
] as const

// Written, allowed and published as the app does it. Those that are there already stay as
// they are, also one that was taken back.
export async function seedQuotes(database: Database, idOf: IdOf) {
  const staff = await idOf(ama.email)
  const now = Date.now()

  for (const { formId, writer, project, daysAgo, ...said } of samples) {
    const [there] = await database
      .select({ id: appFeedback.id })
      .from(appFeedback)
      .where(eq(appFeedback.formId, formId))

    const [about] = await database
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.requestId, project))

    // A test may seed without this project.
    if (there || !about) {
      continue
    }

    const writerId = await idOf(writer.email)
    const sentAt = new Date(now - daysAgo * DAY_MS)

    const { id: feedbackId } = await sendFeedback({
      ctx: { database, actor: writerId },
      input: {
        ...said,
        formId,
        projectId: about.id,
        groupId: "",
        part: "product_design",
        phase: "",
        toImprove: "",
        fileId: "",
        allowsQuote: true,
      },
      now: sentAt,
    })

    await publishQuote({
      ctx: { database, actor: staff, transport: createFakeTransport() },
      input: { feedbackId, quote: said.worksWell },
      now: sentAt,
    })

    // The writer has seen it, so the bell of a sample account counts what it did before.
    await database
      .update(notifications)
      .set({ readAt: sentAt })
      .where(
        and(
          eq(notifications.personId, writerId),
          eq(notifications.kind, "quote_published")
        )
      )
  }
}
