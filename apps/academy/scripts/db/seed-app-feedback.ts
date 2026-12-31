import { stat } from "node:fs/promises"
import path from "node:path"

import { eq } from "drizzle-orm"

import type { Database } from "@/db"
import { appFeedback, files } from "@/db/schema"
import { feedbackChoicesOf } from "@/server/app-feedback/feedback-choices"
import { markReviewed } from "@/server/app-feedback/review-feedback"
import { sendFeedback } from "@/server/app-feedback/send-feedback"

import { akua, ama, kwaku, mensahBonsu } from "./seed-data"
import type { IdOf } from "./seed-supervisors"

const DAY_MS = 24 * 60 * 60 * 1000

const SCREENSHOT = "gemba-floor.png"

const nothing = {
  projectId: "",
  groupId: "",
  phase: "",
  worksWell: "",
  toImprove: "",
  fileId: "",
  allowsQuote: false,
}

// A sample picture is kept with the app in public/seed-files, so it opens without storage.
async function screenshotOf(database: Database, uploadedBy: string) {
  const { size } = await stat(
    path.join(process.cwd(), "public", "seed-files", SCREENSHOT)
  )

  const [file] = await database
    .insert(files)
    .values({
      storage: "seed",
      key: "gemba-floor--appfeedback.png",
      name: "parts-list.png",
      size,
      contentType: "image/png",
      uploadedBy,
    })
    .returning({ id: files.id })

  return file!.id
}

// Three pieces of feedback about Academy, sent as the app sends them: a new one with a
// screenshot, a reviewed one, and one whose writer allows a quote. Those that are there
// already stay as they are.
export async function seedAppFeedback(
  database: Database,
  idOf: IdOf
): Promise<void> {
  const now = Date.now()

  const isThere = async (formId: string) =>
    (
      await database
        .select({ id: appFeedback.id })
        .from(appFeedback)
        .where(eq(appFeedback.formId, formId))
    ).length > 0

  const student = await idOf(kwaku.email)
  const supervisor = await idOf(mensahBonsu.email)
  const contact = await idOf(akua.email)

  // The first project or department the form offers them in a role.
  async function offered(personId: string, role: string) {
    const { roles } = await feedbackChoicesOf(database, personId)

    return roles.find((each) => each.role === role)
  }

  const fromStudent = "0b5d8f4e-5a18-4a51-9d51-000000000001"

  if (!(await isThere(fromStudent))) {
    const project = (await offered(student, "student"))?.projects.find(
      ({ track }) => track === "AC-PD"
    )

    await sendFeedback({
      ctx: { database, actor: student },
      input: {
        ...nothing,
        formId: fromStudent,
        role: "student",
        projectId: project?.id ?? "",
        part: "product_design",
        phase: project ? "02A" : "",
        rating: "4",
        worksWell:
          "The checks before we submit showed us two missing loads.\nWe fixed them the same day.",
        toImprove: "The parts list is hard to read on a phone.",
        fileId: await screenshotOf(database, student),
      },
      now: new Date(now - DAY_MS),
    })
  }

  const fromSupervisor = "0b5d8f4e-5a18-4a51-9d51-000000000002"

  if (!(await isThere(fromSupervisor))) {
    const { id: feedbackId } = await sendFeedback({
      ctx: { database, actor: supervisor },
      input: {
        ...nothing,
        formId: fromSupervisor,
        role: "supervisor",
        part: "getting_started",
        rating: "3",
        toImprove:
          "I would like one email a week with all phases that wait, in place of one for each.",
      },
      now: new Date(now - 6 * DAY_MS),
    })

    await markReviewed({
      ctx: { database, actor: await idOf(ama.email) },
      input: { feedbackId },
      now: new Date(now - 5 * DAY_MS),
    })
  }

  const fromContact = "0b5d8f4e-5a18-4a51-9d51-000000000003"

  if (!(await isThere(fromContact))) {
    const department = (await offered(contact, "department_contact"))?.groups[0]

    if (department) {
      await sendFeedback({
        ctx: { database, actor: contact },
        input: {
          ...nothing,
          formId: fromContact,
          role: "department_contact",
          groupId: department.id,
          part: "research",
          rating: "5",
          worksWell:
            "I confirm a supervisor in one minute, and I see which teams wait for me.",
          allowsQuote: true,
        },
        // Its permission is there for the day quotes are switched on.
        hasQuotes: true,
        now: new Date(now - 3 * DAY_MS),
      })
    }
  }
}
