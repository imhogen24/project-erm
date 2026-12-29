import type { ActionContext } from "@imhogen/engine/context"
import { uploadedFileContent } from "@imhogen/engine/files/files"
import { storages, type Storages } from "@imhogen/engine/files/storage"
import {
  renderDocument,
  type Block,
  type DocumentContent,
  type FileAfter,
  type Part,
  type TitlePicture,
  type TitleSheet,
} from "@imhogen/engine/pdf/document-pdf"
import type { Look } from "@imhogen/engine/pdf/paper"
import { pdfFileName, type RecordPdf } from "@imhogen/engine/pdf/pdf-response"
import { readPictures } from "@imhogen/engine/pdf/pictures"
import type { Section } from "@imhogen/engine/pdf/record-document"
import { shownWhen } from "@imhogen/engine/pdf/record-pdf"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import { and, eq } from "drizzle-orm"

import { files } from "@/db/schema"
import { isApproved } from "@/lib/phase-state"
import { academicLevelNames } from "@/lib/project-fields"
import { researchLimits } from "@/lib/research-vault"
import { roleNames } from "@/lib/role-names"
import { teamKindNames } from "@/lib/supervisor-requests"
import { projectNotFound } from "@/server/projects/project-errors"
import { readTeam } from "@/server/projects/read-team"
import { groupShown } from "@/server/projects/team-group"
import { openProject } from "@/server/projects/with-project"
import {
  readThesis,
  type ResolvedFile,
  type Thesis,
  type ThesisChapter,
} from "@/server/thesis/read-thesis"
import { hasThesisWatermark } from "@/server/workspaces/clean-copy"
import { WATERMARK } from "@/server/workspaces/watermark"

import { fonts } from "./fonts"
import {
  NOT_APPROVED,
  partOfChapter,
  pictureOf,
  sourceOf,
  writtenIn,
} from "./thesis-chapter-part"

type Asked = {
  ctx: ActionContext
  // The whole thesis, or one chapter by its ID, such as "CH-04".
  input: { projectId: string; chapter?: string }
  // When it is downloaded, which the foot says.
  now?: Date
  storage?: Storages
}

// The largest file that is attached.
export const LARGEST_FILE = 25 * 1024 * 1024

const NOT_ATTACHED = "This file could not be attached."

const dayIn = (when: Date) => shownDay(when.toISOString().slice(0, 10))

export function stateLine(
  { standing, approval }: Pick<Thesis, "standing" | "approval">,
  now: Date
): string {
  if (isApproved(standing.state)) {
    return approval
      ? `Approved by ${approval.by}, ${dayIn(approval.at)}`
      : "Approved"
  }

  return `${standing.state === "in_review" ? "In review" : "Draft"}, ${dayIn(now)}`
}

// The cover and the picture beside it, each with its line. One of the two alone stands
// where the cover does, with no line.
function picturesOn({
  cover,
  besideCover,
  secondPicture,
}: ThesisChapter): Pick<TitleSheet, "pictures"> {
  if (cover && besideCover && secondPicture) {
    return {
      pictures: [
        { ...pictureOf(cover), under: secondPicture.coverCaption },
        { ...pictureOf(besideCover), under: secondPicture.caption },
      ],
    }
  }

  const only = cover ?? besideCover

  return only ? { pictures: [pictureOf(only)] } : {}
}

async function titleSheetOf(
  ctx: ActionContext,
  thesis: Thesis,
  now: Date
): Promise<TitleSheet> {
  const { project, chapters } = thesis
  const input = { projectId: project.id }
  const { details } = await openProject({ ctx, input })
  const { students, supervisor } = await readTeam({ ctx, input })
  const joined = students.filter(({ isOnProject }) => isOnProject)
  const isLeader = ({ roles }: (typeof joined)[number]) => roles.includes("PL")
  const others = joined.filter((student) => !isLeader(student))

  const titled = chapters.find(({ cover, besideCover }) => cover ?? besideCover)

  const facts: [label: string, lines: string[]][] = [
    ["Kind of project", [academicLevelNames[details.academicLevel]]],
    [
      "Where",
      [
        details.teamKind === "independent"
          ? teamKindNames.independent
          : await groupShown(ctx.database, details),
      ],
    ],
    ["Project ID", [project.requestId]],
    ["Project leader", joined.filter(isLeader).map(({ name }) => name)],
    [
      "Team",
      others.map(({ name, roles }) =>
        [name, ...roles.map((role) => roleNames[role])].join(", ")
      ),
    ],
    [
      "Supervisor",
      supervisor?.confirmation.status === "confirmed"
        ? [[supervisor.name, supervisor.title].filter(Boolean).join(", ")]
        : [],
    ],
    // From the start, confirmed on P8.3 or not, so no copy goes out without them.
    [
      "Limits of this research",
      project.serviceTrack === "AC-RD" ? researchLimits : [],
    ],
  ]

  return {
    title: project.name,
    facts: facts.flatMap(([label, lines]) =>
      lines.length === 0 ? [] : [{ label, lines }]
    ),
    state: stateLine(thesis, now),
    ...(titled && picturesOn(titled)),
  }
}

// CH-01 is the title sheet, and has a page of its own only for its sections.
const isTitleSheet = ({ hasCover }: ThesisChapter) => hasCover === true

const hasPage = (chapter: ThesisChapter) =>
  chapter.leftOut === undefined &&
  (!isTitleSheet(chapter) || writtenIn(chapter).length > 0)

// A file of approved work to join after the chapters. Only what readThesis found in an
// approved record, or in the kept copy of the version in force, is ever read.
async function fileAfter(
  { database }: ActionContext,
  projectId: string,
  file: ResolvedFile,
  storage: Storages
): Promise<FileAfter> {
  if (file.isRemoved) {
    return { name: "Attached file", missing: NOT_APPROVED }
  }

  const named = {
    name: file.fileName,
    line: `From ${file.name.split(":")[0]!} (${sourceOf(file)})`,
    missing: NOT_ATTACHED,
  }

  const [stored] = await database
    .select({ size: files.size })
    .from(files)
    .where(and(eq(files.id, file.fileId), eq(files.projectId, projectId)))

  if (!stored || stored.size > LARGEST_FILE) {
    return named
  }

  return {
    ...named,
    async read() {
      const { bytes } = await uploadedFileContent(
        database,
        projectId,
        file.fileId,
        storage
      )

      if (bytes.length > LARGEST_FILE) {
        throw new Error("It is larger than it said")
      }

      return bytes
    },
  }
}

type Read = (sections: readonly Section[]) => Promise<Section[]>

async function withBytes(
  picture: TitlePicture,
  read: Read
): Promise<TitlePicture> {
  const [found] = await read([picture])

  return found?.kind === "drawing"
    ? { ...found, under: picture.under }
    : picture
}

const withPictures = async (part: Part, read: Read): Promise<Part> => ({
  ...part,
  blocks: await Promise.all(
    part.blocks.map(async (block): Promise<Block> =>
      block.kind === "table" || block.kind === "figure"
        ? { ...block, sections: await read(block.sections) }
        : block
    )
  ),
})

// What the PDF of the thesis, or of one chapter of it, holds and how it looks. It reads
// the chapters through readThesis alone, which refuses whoever may not read them. A
// chapter that is left out, or does not exist, is refused in the same way.
export async function thesisContent({
  ctx,
  input: { projectId, chapter: asked },
  now = new Date(),
  storage = storages,
}: Asked): Promise<{
  fileName: string
  content: DocumentContent
  look: Look
  files: FileAfter[]
}> {
  const thesis = await readThesis({ ctx, input: { projectId } })
  const { project, limitations } = thesis

  const only =
    asked === undefined
      ? undefined
      : thesis.chapters.find(
          ({ id, leftOut }) => id === asked && leftOut === undefined
        )

  if (asked !== undefined && !only) {
    throw projectNotFound()
  }

  const chapters = (only ? [only] : thesis.chapters).filter(hasPage)

  const read: Read = (sections) =>
    readPictures(ctx.database, project.id, sections, storage)

  const sheet =
    !only || isTitleSheet(only)
      ? await titleSheetOf(ctx, thesis, now)
      : undefined

  const [first, second] = await Promise.all(
    (sheet?.pictures ?? []).flatMap((picture) =>
      picture ? [withBytes(picture, read)] : []
    )
  )

  const attached: FileAfter[] = []

  for (const file of chapters.flatMap((chapter) => chapter.files)) {
    attached.push(await fileAfter(ctx, project.id, file, storage))
  }

  return {
    fileName: pdfFileName(
      only ? `${only.id} ${only.name}` : "Thesis",
      project.name
    ),
    content: {
      title: project.name,
      subject: only ? only.name : "Thesis",
      ...(sheet && {
        titleSheet: {
          ...sheet,
          pictures: first && [first, second],
        },
      }),
      ...(!only && { contents: "Contents" }),
      parts: await Promise.all(
        chapters.map((chapter) =>
          withPictures(partOfChapter(chapter, limitations), read)
        )
      ),
      foot: `${project.name} · Downloaded ${shownWhen(now)} UTC`,
    },
    look: {
      fonts,
      unreadable: "This drawing could not be read.",
      ...((await hasThesisWatermark(ctx.database, project.id)) && {
        watermark: WATERMARK,
      }),
    },
    files: attached,
  }
}

// The thesis, or one chapter of it, as a PDF for this person. It is made afresh each time
// and changes nothing.
export async function thesisPdf(asked: Asked): Promise<RecordPdf> {
  const {
    fileName,
    content,
    look,
    files: attached,
  } = await thesisContent(asked)

  return { fileName, content: await renderDocument(content, look, attached) }
}
