import type { ActionContext } from "@imhogen/engine/context"
import { isEngineError } from "@imhogen/engine/errors"
import { fileIdOf, fileReference } from "@imhogen/engine/fields/file-reference"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import { storedLinks } from "@imhogen/engine/files/files"
import { and, desc, eq, inArray, ne } from "drizzle-orm"

import { files, toolRecords } from "@/db/schema"
import { minutesStateNames } from "@/lib/minutes/words"
import { isApproved } from "@/lib/phase-state"
import { phaseTreeOf } from "@/server/phases/phase-tree"
import { pickKey } from "@/lib/project-emails/attachments"
import type {
  AttachableGroup,
  AttachableOption,
} from "@/lib/project-emails/shown"
import {
  minutesPdfPath,
  screenPdfPath,
  thesisPdfPath,
} from "@/lib/project-paths"
import { phaseTitle, routes } from "@/lib/project-routes"
import { toolTitle } from "@/lib/tool-id"
// The tools, through which uploaded PDF links on started screens are found.
import "@/lib/tools"
import { listMinutes } from "@/server/minutes/read-minutes"
import { openProject, type OpenedProject } from "@/server/projects/with-project"
import { thesisIn } from "@/server/thesis/read-thesis"

const PDF_TYPE = "application/pdf"

export const THESIS_TARGET_ID = "thesis"

// One attachable item as the server uses it, carrying `recordId` for screen PDFs.
export type AttachableEntry = AttachableOption & {
  recordId?: string
}

export type Attachable = {
  groups: AttachableGroup[]
  byKey: ReadonlyMap<string, AttachableEntry>
}

const recordStateText = (state: string): string =>
  state === "locked" ? "Approved" : state === "submitted" ? "In review" : "Draft"

const uploadedPdfHref = (recordId: string, fileId: string) =>
  `/api/files/${recordId}?ref=${encodeURIComponent(fileReference(fileId))}`

// Everything one person may attach to an official email of this project:
// 1. One heading for each opened phase in route order: started screens (chapters
//    included, never left-out chapters), then uploaded PDFs held on those screens now.
// 2. Thesis, once the last phase has opened.
// 3. Minutes: finalized and approved minutes, never drafts.
// Headings with nothing under them are omitted. No PDF is made here.
export async function attachableFor(
  ctx: ActionContext,
  opened: Pick<OpenedProject, "project">
): Promise<Attachable> {
  const { database } = ctx
  const { project } = opened
  const projectId = project.id
  const routePhases = routes[project.serviceTrack].phases

  const [{ workbooks }, { minutes }] = await Promise.all([
    phaseTreeOf(ctx, opened),
    listMinutes({ ctx, input: { projectId } }),
  ])

  const openToolIds = workbooks.flatMap(({ tools }) =>
    tools.filter((tool) => tool.open).map(({ toolId }) => toolId)
  )

  const records =
    openToolIds.length === 0
      ? []
      : await database
          .selectDistinctOn([toolRecords.toolId], {
            id: toolRecords.id,
            toolId: toolRecords.toolId,
            state: toolRecords.state,
            payload: toolRecords.payload,
          })
          .from(toolRecords)
          .where(
            and(
              eq(toolRecords.projectId, projectId),
              inArray(toolRecords.toolId, openToolIds),
              ne(toolRecords.state, "void")
            )
          )
          .orderBy(toolRecords.toolId, desc(toolRecords.cycle))

  const recordByTool = new Map(records.map((record) => [record.toolId, record]))

  // Collect every uploaded file reference held by a started screen of an opened phase.
  const linksByTool = new Map<string, string[]>()
  const allFileIds = new Set<string>()

  for (const record of records) {
    const ids = [
      ...new Set(
        storedLinks(record.toolId, record.payload).flatMap((link) => {
          const id = fileIdOf(link)

          return id ? [id] : []
        })
      ),
    ]

    linksByTool.set(record.toolId, ids)

    for (const id of ids) {
      allFileIds.add(id)
    }
  }

  const uploadedPdfs =
    allFileIds.size === 0
      ? []
      : await database
          .select({ id: files.id, name: files.name })
          .from(files)
          .where(
            and(
              inArray(files.id, [...allFileIds]),
              eq(files.projectId, projectId),
              eq(files.contentType, PDF_TYPE)
            )
          )

  const pdfNameById = new Map(uploadedPdfs.map(({ id, name }) => [id, name]))
  const seenUploadIds = new Set<string>()
  const groups: AttachableGroup[] = []
  const byKey = new Map<string, AttachableEntry>()

  const addGroup = (heading: string, entries: AttachableEntry[]) => {
    if (entries.length === 0) {
      return
    }

    for (const entry of entries) {
      byKey.set(pickKey(entry), entry)
    }

    groups.push({
      heading,
      items: entries.map(({ kind, targetId, name, detail, from, state, href }) => ({
        kind,
        targetId,
        name,
        detail,
        from,
        state,
        href,
      })),
    })
  }

  for (const workbook of workbooks) {
    const phase = routePhases.find((each) => each.workbook === workbook.id)

    if (!phase) {
      continue
    }

    const heading = phaseTitle(phase)
    const screenEntries: AttachableEntry[] = []
    const uploadEntries: AttachableEntry[] = []

    for (const tool of workbook.tools) {
      if (!tool.open) {
        continue
      }

      const record = recordByTool.get(tool.toolId)

      if (!record) {
        continue
      }

      const name = toolTitle({ toolId: tool.toolId, name: tool.name })
      const state = recordStateText(record.state)

      screenEntries.push({
        kind: "screen",
        targetId: tool.toolId,
        name,
        detail: state,
        from: heading,
        state,
        href: screenPdfPath({
          projectId,
          toolId: tool.toolId,
          recordId: record.id,
        }),
        recordId: record.id,
      })

      for (const fileId of linksByTool.get(tool.toolId) ?? []) {
        const fileName = pdfNameById.get(fileId)

        if (fileName === undefined || seenUploadIds.has(fileId)) {
          continue
        }

        seenUploadIds.add(fileId)
        uploadEntries.push({
          kind: "upload",
          targetId: fileId,
          name: fileName,
          detail: name,
          from: name,
          state: "-",
          href: uploadedPdfHref(record.id, fileId),
        })
      }
    }

    addGroup(heading, [...screenEntries, ...uploadEntries])
  }

  // Whole thesis, once the last phase has opened.
  const lastWorkbook = workbooks.at(-1)

  const lastOpened =
    lastWorkbook?.morePages?.some(({ open }) => open) ||
    lastWorkbook?.tools.some(({ open }) => open)

  if (lastOpened) {
    try {
      const thesis = await thesisIn({ ctx, input: { projectId } })

      const state = isApproved(thesis.standing.state)
        ? "Approved"
        : thesis.standing.state === "in_review"
          ? "In review"
          : "Draft"

      addGroup("Thesis", [
        {
          kind: "thesis",
          targetId: THESIS_TARGET_ID,
          name: "Thesis",
          detail: state,
          from: phaseTitle(thesis.phase),
          state,
          href: thesisPdfPath(projectId),
        },
      ])
    } catch (error) {
      if (!isEngineError(error, "NOT_FOUND")) {
        throw error
      }
    }
  }

  // Finalized and approved minutes, never drafts.
  const minuteEntries: AttachableEntry[] = minutes.flatMap((row) => {
    if (row.state === "draft") {
      return []
    }

    const name = row.title.trim() || "No title"

    return [
      {
        kind: "minutes",
        targetId: row.id,
        name,
        detail: row.date ? shownDay(row.date) : "-",
        from: "Minutes",
        state: minutesStateNames[row.state],
        href: minutesPdfPath(row.id),
      },
    ]
  })

  addGroup("Minutes", minuteEntries)

  return { groups, byKey }
}

// Lists what this person may attach to an official email of the project.
export async function listAttachable({
  ctx,
  input: { projectId },
}: {
  ctx: ActionContext
  input: { projectId: string }
}): Promise<Attachable> {
  const opened = await openProject({ ctx, input: { projectId } })

  return attachableFor(ctx, opened)
}
