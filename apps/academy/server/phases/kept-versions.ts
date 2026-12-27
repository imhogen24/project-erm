import type { Database } from "@/db"
import type { JsonObject } from "@imhogen/engine/db/schema"
import type { Reader } from "@imhogen/engine/permissions"
import { and, asc, desc, eq, inArray } from "drizzle-orm"

import {
  people,
  phaseChangeRequests,
  phaseSubmissions,
  phaseVersionRecords,
  phaseVersions,
  type PhaseSubmission,
} from "@/db/schema"
import type { FailedTest } from "@/db/project-lists"
import type { Workbook } from "@/db/workbook-list"

type PhaseOf = { projectId: string; workbook: Workbook }

export type KeptVersion = {
  id: string
  number: number
  // The submission that was approved as this version, with its signatures.
  submission: PhaseSubmission
  approvedAt: Date
  approvedBy: string
}

// The tests that still failed when a submission was approved for the thesis only. One
// that asked for that, and passed after all, has none.
export const keptTestsOf = ({
  isThesisOnly,
  failedTests,
}: Pick<PhaseSubmission, "isThesisOnly" | "failedTests">): FailedTest[] =>
  isThesisOnly ? (failedTests ?? []) : []

// Every kept version of a phase, the newest first, whether or not its page lists
// it.
export async function keptVersionsOf(
  database: Reader,
  { projectId, workbook }: PhaseOf
): Promise<KeptVersion[]> {
  const rows = await database
    .select({
      id: phaseVersions.id,
      number: phaseVersions.number,
      submission: phaseSubmissions,
      approvedBy: people.name,
    })
    .from(phaseVersions)
    .innerJoin(
      phaseSubmissions,
      eq(phaseSubmissions.id, phaseVersions.submissionId)
    )
    .innerJoin(people, eq(people.id, phaseSubmissions.decidedBy))
    .where(
      and(
        eq(phaseVersions.projectId, projectId),
        eq(phaseVersions.workbook, workbook)
      )
    )
    .orderBy(desc(phaseVersions.number))

  // The database refuses a decided submission without its time.
  return rows.map((row) => ({ ...row, approvedAt: row.submission.decidedAt! }))
}

// When the last request that replaced each of these versions was approved, by the
// version's id.
export async function replacedAt(
  database: Reader,
  versionIds: string[]
): Promise<ReadonlyMap<string, Date>> {
  const rows =
    versionIds.length === 0
      ? []
      : await database
          .select({
            versionId: phaseChangeRequests.replacesVersionId,
            at: phaseChangeRequests.decidedAt,
          })
          .from(phaseChangeRequests)
          .where(inArray(phaseChangeRequests.replacesVersionId, versionIds))
          .orderBy(asc(phaseChangeRequests.decidedAt))

  return new Map(
    rows.flatMap(({ versionId, at }) =>
      versionId && at ? [[versionId, at] as const] : []
    )
  )
}

export const keptRecordsOf = (database: Reader, versionId: string) =>
  database
    .select()
    .from(phaseVersionRecords)
    .where(eq(phaseVersionRecords.versionId, versionId))
    .orderBy(asc(phaseVersionRecords.toolId))

// The answers a record had in each kept version of its phase, for a file that only
// one of those holds. It checks nobody: the engine asks once it knows that the
// person may read the record.
export async function olderCopiesOf(
  database: Pick<Database, "select">,
  recordId: string
): Promise<JsonObject[]> {
  const copies = await database
    .select({ payload: phaseVersionRecords.payload })
    .from(phaseVersionRecords)
    .where(eq(phaseVersionRecords.recordId, recordId))

  return copies.map(({ payload }) => payload)
}
