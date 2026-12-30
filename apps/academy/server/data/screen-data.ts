import type { JsonObject } from "@imhogen/engine/db/schema"
import { fileIdOf, fileReference } from "@imhogen/engine/fields/file-reference"
import { fileNameOf, type MadeFile } from "@imhogen/engine/files/file-response"
import { storedLinks } from "@imhogen/engine/files/files"
import { and, eq, inArray } from "drizzle-orm"

import type { Database } from "@/db"
import { files } from "@/db/schema"
import type { ShownPhaseState } from "@/lib/phase-state"
import { phaseTitle } from "@/lib/project-routes"
import { screenData, SCHEMA_VERSION, type ScreenData } from "@/lib/screen-data"
import {
  downloadName,
  screenOfRecord,
  type RecordAsked,
} from "@/server/phases/screen-of-record"
import type { ShownScreen } from "@/server/phases/shown-screen"

import { payloadHash } from "./payload-hash"
import { answersIn, fieldsOf, workedOutOf } from "./screen-fields"

type Asked = RecordAsked & {
  // When it is downloaded.
  now?: Date
}

type Standing = Pick<ScreenData["phase"], "state" | "thesis_only">

const drafted: Standing = { state: "open", thesis_only: false }

const skipped: Standing = { state: "skipped", thesis_only: false }

// Where the phase stands, in the format's own fixed list. A new state fails the type
// check here until it has its place. One the list cannot say needs the next
// schema_version.
const standings: Record<ShownPhaseState, Standing> = {
  open: drafted,
  open_for_change: drafted,
  sent_back: drafted,
  in_review: { state: "in_review", thesis_only: false },
  approved: { state: "approved", thesis_only: false },
  approved_thesis_only: { state: "approved", thesis_only: true },
  skipped,
  // One that never opened gives no file, so this one was skipped and waits for the
  // phase before it.
  not_open: skipped,
}

function phaseOf(shown: ShownScreen) {
  const { phase, version } = shown
  const about = { workbook: phase.workbook, title: phaseTitle(phase) }

  if (version) {
    return {
      ...about,
      state: "approved",
      version: version.number,
      thesis_only: version.isThesisOnly,
    }
  }

  const { state, thesis_only } = standings[shown.standing.state]

  return {
    ...about,
    state,
    version: state === "approved" ? shown.standing.version : null,
    thesis_only,
  }
}

// The uploads the answers point to, once each, in the order they are met. Never where
// they are stored.
async function filesIn(
  database: Pick<Database, "select">,
  projectId: string,
  toolId: string,
  payload: JsonObject
) {
  const ids = [
    ...new Set(
      storedLinks(toolId, payload).flatMap((link) => fileIdOf(link) ?? [])
    ),
  ]

  if (ids.length === 0) {
    return []
  }

  const found = await database
    .select({ id: files.id, name: files.name, type: files.contentType })
    .from(files)
    .where(and(inArray(files.id, ids), eq(files.projectId, projectId)))

  return ids.flatMap((id) => {
    const file = found.find((each) => each.id === id)

    return file
      ? [{ ref: fileReference(id), name: file.name, type: file.type }]
      : []
  })
}

// One screen as data, for this person: its answers as they are stored, what the app
// worked out and what each key means. It changes nothing, and names nobody who
// prepared, signed or approved the work.
export async function screenDataOf({
  ctx,
  input,
  now = new Date(),
}: Asked): Promise<{
  name: string[]
  data: ScreenData
  // The screen it was made of, which only says how its rows lie.
  tool: ShownScreen["tool"]
  values: JsonObject
}> {
  const shown = await screenOfRecord({ ctx, input })
  const { project, tool, values, live } = shown

  const name = downloadName(shown)
  const fields = fieldsOf(tool)
  const payload = answersIn(values, fields)

  const data = screenData.parse({
    schema_version: SCHEMA_VERSION,
    exported_at: now.toISOString(),
    project: {
      id: project.requestId,
      title: project.name,
      route: project.serviceTrack,
    },
    phase: phaseOf(shown),
    tool_id: tool.id,
    tool_name: name[0],
    fields,
    payload,
    worked_out: workedOutOf(tool, payload, live),
    files: await filesIn(ctx.database, project.id, tool.id, payload),
    sha256_hash: payloadHash(payload),
  })

  return { name, data, tool, values }
}

// The same as a file a person can read too.
export async function screenDataFile(asked: Asked): Promise<MadeFile> {
  const { name, data } = await screenDataOf(asked)

  return {
    fileName: fileNameOf("json", ...name),
    content: Buffer.from(`${JSON.stringify(data, null, 2)}\n`, "utf8"),
  }
}
