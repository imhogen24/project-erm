import type { Database } from "../db"
import { can } from "../permissions/permissions"
import { assertProjectActive } from "../projects/projects"

// The screen a file is attached to.
type Target = { projectId: string; toolId: string }

export type UploadChecks = {
  // Who is signed in on the request, or null.
  session: (headers: Headers) => Promise<{ user: { id: string } } | null>
  database: () => Database
  // Why this person may not upload here, in the app's own words, asked before
  // the checks every app has. Undefined lets those decide.
  refusal?: (
    database: Database,
    actor: string,
    target: Target
  ) => Promise<string | undefined>
}

const NOT_YOURS = "You cannot attach files to this tool"

// Who uploads a file to this screen, and the project it is for, or the words
// that refuse it. Only someone who may write the tool, on an active project,
// attaches files to its record. Every storage's upload route asks this first.
export async function whoUploads(
  { session, database, refusal }: UploadChecks,
  headers: Headers,
  { projectId, toolId }: Target
): Promise<{ personId: string; projectId: string } | { refused: string }> {
  const signedIn = await session(headers)

  if (!signedIn) {
    return { refused: NOT_YOURS }
  }

  const personId = signedIn.user.id
  const refused = await refusal?.(database(), personId, { projectId, toolId })

  if (refused !== undefined) {
    return { refused }
  }

  if (!(await can(database(), personId, projectId, toolId, "write"))) {
    return { refused: NOT_YOURS }
  }

  try {
    await database().transaction((transaction) =>
      assertProjectActive(transaction, projectId)
    )
  } catch {
    return { refused: "This project is not active" }
  }

  return { personId, projectId }
}
