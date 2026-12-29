import type { Database } from "@/db"
import type { JsonObject, RecordState } from "@/db/schema"
import { changedFilesOf } from "@/lib/changed-files"
import { answerShown, type RequestRow } from "@/lib/request-sheet"
import { clientChangesOf } from "@/server/intake/client-requests"
import { getClientRequestPreview } from "@/server/intake/preview"
import type { Section } from "@imhogen/engine/pdf/record-document"

function answerOf({ value, was }: RequestRow) {
  return was === undefined
    ? answerShown(value)
    : `${answerShown(value)}\nWas: ${answerShown(was)}`
}

// D1.1's answers, which its record does not hold, as the D1.1 page shows them
// to this person: the web form's groups, then the files the client added or
// took off. What the client changed is marked only while D1.1 is locked, as
// on the page. The answers are client details, so nothing here puts them in
// a log or an error message.
export async function clientRequestSections(
  database: Database,
  personId: string,
  record: { projectId: string; state: RecordState },
  // D1.1's own values, with the files as they are now.
  values: JsonObject
): Promise<Section[]> {
  const changes =
    record.state === "locked"
      ? await clientChangesOf(database, personId, record.projectId)
      : null

  const request = await getClientRequestPreview(
    database,
    personId,
    record.projectId,
    changes?.answers
  )

  if (!request) {
    return [{ kind: "text", title: "", text: "This project has no web form." }]
  }

  const changedFiles = changedFilesOf(changes, values)

  return [
    ...request.groups.map((group): Section => ({
      kind: "rows",
      title: group.title,
      rows: group.rows.map((row) => ({
        label: row.label,
        value: answerOf(row),
      })),
    })),
    ...(changedFiles.length === 0
      ? []
      : [
          {
            kind: "rows" as const,
            title: "Changed files",
            rows: changedFiles.map(({ name, change }) => ({
              label: name,
              value: change,
            })),
          },
        ]),
  ]
}
