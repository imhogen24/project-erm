import { z } from "zod"

// The file Export data gives: one screen of one project, its answers and what they
// mean. This is the only description of the format. The export is checked against it,
// and an import reads with it. When its number goes up is in
// docs/ACADEMY_STUDIOS/_.md. A key this code does not know is passed over, because
// adding one does not change the number.
export const SCHEMA_VERSION = 1

// What one key holds. `columns` names the keys of each row of a table, and the parts
// of any other type that has some, such as a drawing's two files.
const dataField = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  // As the screen's definition names it, such as "number" or "select".
  type: z.string().min(1),
  get columns() {
    return z.array(dataField).optional()
  },
})

export type DataField = z.output<typeof dataField>

const aboutPhase = { workbook: z.string().min(1), title: z.string().min(1) }

// Only approved answers have a version, and only their approval can be a thesis-only
// pass.
const phase = z.discriminatedUnion("state", [
  z.object({
    ...aboutPhase,
    state: z.literal("approved"),
    version: z.int().min(1),
    thesis_only: z.boolean(),
  }),
  z.object({
    ...aboutPhase,
    state: z.enum(["open", "in_review", "skipped"]),
    version: z.null(),
    thesis_only: z.literal(false),
  }),
])

const answers = z.record(z.string(), z.json())

export const screenData = z.object({
  schema_version: z.literal(SCHEMA_VERSION),
  exported_at: z.iso.datetime(),
  project: z.object({
    id: z.string().min(1),
    title: z.string().min(1),
    route: z.string().min(1),
  }),
  phase,
  tool_id: z.string().min(1),
  tool_name: z.string().min(1),
  fields: z.array(dataField),
  payload: answers,
  worked_out: answers,
  files: z.array(
    z.object({
      ref: z.string().startsWith("file:"),
      name: z.string(),
      type: z.string(),
    })
  ),
  // Tells whether two files hold the same answers. Anyone can work one out, so it
  // never proves that a file came from Academy.
  sha256_hash: z.string().regex(/^[0-9a-f]{64}$/),
})

export type ScreenData = z.output<typeof screenData>
