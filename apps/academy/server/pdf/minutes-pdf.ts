import type { ActionContext } from "@imhogen/engine/context"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import type { Look } from "@imhogen/engine/pdf/paper"
import { pdfFileName, type RecordPdf } from "@imhogen/engine/pdf/pdf-response"
import {
  sectionsOf,
  widestTable,
  type Section,
} from "@imhogen/engine/pdf/record-document"
import {
  renderRecord,
  shownWhen,
  type Content,
} from "@imhogen/engine/pdf/record-pdf"
import { eq } from "drizzle-orm"

import { meetingMinutes, projects } from "@/db/schema"
import { minutesSums } from "@/lib/minutes/form-sums"
import { nameOfIssue } from "@/lib/minutes/issues"
import { memberKey } from "@/lib/minutes/record-link"
import { textIn, typedRows } from "@/lib/minutes/rows"
import type { ShownMinutes } from "@/lib/minutes/shown"
import { minutesStateNames } from "@/lib/minutes/words"
import { minutesNotThere } from "@/server/minutes/minutes-errors"
import { readMinutes } from "@/server/minutes/read-minutes"
import { hasWatermark, WATERMARK } from "@/server/workspaces/watermark"

import { fonts } from "./fonts"

type Asked = {
  ctx: ActionContext
  input: { minutesId: string }
  // When it is downloaded, which every page says.
  now?: Date
}

// A table with this many columns is too wide for a page that stands, as on the PDF of a
// screen.
const WIDE = 8

// The values with the names of whom and what they hold in place of the IDs, as the panel
// shows them, and without the rows nobody typed in.
function printed(shown: ShownMinutes): JsonObject {
  const { values, form, linkNames, targets } = shown
  const people = [...shown.members, ...shown.noteTakers, ...shown.others]

  const person = (id: string) =>
    people.find((each) => each.id === id)?.label ?? ""

  const named = {
    owner: person,
    assignee: person,
    name: (value) =>
      [...shown.attending, ...shown.everyone].find(({ id }) => id === value)
        ?.label ?? value,
    link: (value) =>
      targets.find(({ link }) => link === value)?.name ??
      linkNames[value] ??
      "",
    member: (value) =>
      shown.students.find(({ id }) => id === value)?.label ??
      linkNames[memberKey(value)] ??
      "",
    issue: nameOfIssue,
  } satisfies Record<string, (value: string) => string>

  const cell = new Map<string, (value: string) => string>(Object.entries(named))

  const tables = form.definition.fields.flatMap((field) =>
    field.type === "table"
      ? [
          [
            field.key,
            typedRows(values, field.key).map(({ row }) =>
              Object.fromEntries(
                Object.entries(row).map(([key, value]) => {
                  const text = textIn(row, key)
                  const name = text === "" ? undefined : cell.get(key)

                  return [key, name ? name(text) : value]
                })
              )
            ),
          ],
        ]
      : []
  )

  return {
    ...values,
    facilitator: person(textIn(values, "facilitator")),
    noteTaker: person(textIn(values, "noteTaker")),
    ...Object.fromEntries(tables),
  }
}

const dayOrNone = (date: string | null) => (date ? shownDay(date) : "-")

function finalSections({ final }: ShownMinutes): Section[] {
  if (!final) {
    return []
  }

  return [
    {
      kind: "table",
      title: "Signed off",
      columns: ["Role", "Person", "Decision", "Date"],
      rows: final.signedOff.map(({ role, person, decision, date }) => [
        role,
        person,
        decision,
        dayOrNone(date),
      ]),
    },
    ...(final.corrections.length === 0
      ? []
      : [
          {
            kind: "table" as const,
            title: "Corrections",
            columns: ["Correction", "By", "Date"],
            rows: final.corrections.map(({ text, person, date }) => [
              text,
              person,
              dayOrNone(date),
            ]),
          },
        ]),
  ]
}

// What the PDF of a set of minutes holds and how it looks: what the panel shows this
// person now, task statuses included. Whoever may not read them is refused as if they
// were not there.
export async function minutesContent({
  ctx,
  input: { minutesId },
  now = new Date(),
}: Asked): Promise<{ fileName: string; content: Content; look: Look }> {
  const { database } = ctx

  const [of] = isUuid(minutesId)
    ? await database
        .select({ project: projects })
        .from(meetingMinutes)
        .innerJoin(projects, eq(projects.id, meetingMinutes.projectId))
        .where(eq(meetingMinutes.id, minutesId))
    : []

  if (!of) {
    throw minutesNotThere()
  }

  const { project } = of

  const shown = await readMinutes({
    ctx,
    input: { projectId: project.id, minutesId },
  })

  const { form, values, final } = shown
  const title = textIn(values, "title").trim() || "No title"

  const sections = [
    ...sectionsOf(form.definition, {
      ...printed(shown),
      ...minutesSums(form, values),
    }),
    ...finalSections(shown),
  ]

  return {
    fileName: pdfFileName(title, project.name),
    content: {
      title,
      subject: project.name,
      line: [project.name, project.requestId, shown.place].join(" · "),
      state: final?.stateLine ?? minutesStateNames[shown.state],
      facts: [],
      foot: `${title} · Downloaded ${shownWhen(now)}`,
      sections,
    },
    look: {
      fonts,
      landscape: widestTable(sections) >= WIDE,
      ...((await hasWatermark(database, project.id)) && {
        watermark: WATERMARK,
      }),
    },
  }
}

// One set of minutes as a PDF, for this person. It changes nothing.
export async function minutesPdf(asked: Asked): Promise<RecordPdf> {
  const { fileName, content, look } = await minutesContent(asked)

  return { fileName, content: await renderRecord(content, look) }
}
