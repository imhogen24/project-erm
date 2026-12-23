import { eq } from "drizzle-orm"

import { people, projects, toolRecords, type JsonObject } from "@/db/schema"
import { elementTypes, startingSubject, titleBlock } from "@/lib/eddms-hub"
import { shownDay } from "@/lib/transmitted-invoice"
import type { Transaction } from "@imhogen/engine/audit"
import { holderOf } from "@imhogen/engine/records/project-reads"
import type { ShownRecord } from "@/server/records/system-values"

type Reader = Pick<Transaction, "select">

// Where D6.5.1 starts before the PM saves anything: 1.0's Subject, 2.0's
// values the PM can change, and Key C's two templates, each as the sheet
// has it.
export function eddmsHubStart(): JsonObject {
  return {
    subject: startingSubject,
    titleBlock: titleBlock.map((row): JsonObject =>
      row.fixed ? {} : { value: row.value }
    ),
    keyC: elementTypes.map(({ template }): JsonObject => ({ template })),
  }
}

// A moment as the sheet writes a day, DD/MM/YYYY.
function dayOf(moment: Date) {
  return shownDay(moment.toISOString().slice(0, 10))
}

// What 1.0's pink fields show, read from the project and the record: its
// name as the Title and the Project, its PM as the Manager, its tier as the
// Category and its request ID as the Part Number; the Designer, the person
// filling it in until it is submitted and then whoever submitted it; and
// the day the record was started, today before it is.
export async function eddmsHubValues(
  database: Reader,
  projectId: string,
  record: ShownRecord,
  writer: string | undefined,
  today = new Date()
): Promise<JsonObject> {
  const [[project], manager, [saved]] = await Promise.all([
    database
      .select({
        name: projects.name,
        requestId: projects.requestId,
        serviceTrack: projects.serviceTrack,
      })
      .from(projects)
      .where(eq(projects.id, projectId)),
    holderOf(database, projectId, "PM"),
    record && record.state !== "notStarted"
      ? database
          .select({ createdAt: toolRecords.createdAt, submitter: people.name })
          .from(toolRecords)
          .leftJoin(people, eq(people.id, toolRecords.submittedBy))
          .where(eq(toolRecords.id, record.id))
      : [],
  ])

  const sent =
    record !== null && !["draft", "notStarted"].includes(record.state)

  return {
    title: project?.name ?? "",
    project: project?.name ?? "",
    manager,
    category: project?.serviceTrack.replace("_", " ") ?? "",
    partNumber: project?.requestId ?? "",
    designer: (sent ? saved?.submitter : writer) ?? "",
    creationDate: dayOf(saved?.createdAt ?? today),
  }
}
