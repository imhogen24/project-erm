import { createHash } from "node:crypto"

import type { JsonValue } from "@imhogen/engine/db/schema"
import { getTool } from "@imhogen/engine/tools/registry"
import { z } from "zod"

import type { Workbook } from "@/db/workbook-list"
import { limitationCode, type ChapterContent } from "@/lib/thesis-review"
import { isMarked, type Limitations } from "@/lib/thesis"

import type { ThesisChapter } from "./read-thesis"

// The estimate, which nobody reviews.
const PAGES_FIELD = "pages"

const text = z.string()

const json = z.json()

// The failed tests as they are stored.
const dataOf = (value: Limitations["tests"][number]["tests"]): JsonValue =>
  json.parse(JSON.parse(JSON.stringify(value)))

// A value without what says nothing: an answer that was emptied is one that was never
// given. A number reads the same stored as text. Keys are in order, and items keep their
// place.
function plain(value: JsonValue): JsonValue | undefined {
  if (Array.isArray(value)) {
    return value.length === 0
      ? undefined
      : value.map((each) => plain(each) ?? null)
  }

  if (value instanceof Object) {
    const said = Object.entries(value)
      .flatMap(([key, each]) => {
        const left = plain(each)

        return left === undefined ? [] : [[key, left] as const]
      })
      .toSorted(([one], [other]) => (one < other ? -1 : 1))

    return said.length === 0 ? undefined : Object.fromEntries(said)
  }

  const written = text.safeParse(value)

  return written.success
    ? written.data.trim() || undefined
    : value === null
      ? undefined
      : String(value)
}

// The hash of data, the same for the same answers however they are stored. The approval
// of a test plan (server/test-plan/) uses it too.
export const hashOf = (value: JsonValue) =>
  createHash("sha256")
    .update(JSON.stringify(plain(value) ?? null))
    .digest("hex")

// What the app adds to a chapter about the limitations, by the phase it comes from.
function limitationsBy({ tests, results, skipped }: Limitations) {
  const phases = new Map<Workbook, JsonValue[]>()

  const add = (workbook: Workbook, what: JsonValue) =>
    phases.set(workbook, [...(phases.get(workbook) ?? []), what])

  for (const each of tests) {
    add(each.phase.workbook, { tests: dataOf(each.tests) })
  }

  for (const { phase, key, reason } of results) {
    add(phase.workbook, { result: key, reason })
  }

  for (const { workbook } of skipped) {
    add(workbook, "skipped")
  }

  return [...phases]
}

// The hash of everything the thesis says in a chapter: the team's answers, what its
// picks hold, and what the app adds. It is of data alone (part-holds.ts), so a release
// that words or draws something in another way takes no approval back. The version a pick comes from is no part of it, so
// an approval stays when a phase is approved again with the same data. Neither are the
// estimated pages, the chapter's number and its name. `sources` says what came from
// which earlier phase. Nothing for a chapter nobody started.
export function contentOf(
  {
    toolId,
    answers,
    sections,
    files,
  }: Pick<ThesisChapter, "toolId" | "answers" | "sections" | "files">,
  limitations: Limitations | undefined
): ChapterContent | undefined {
  if (!answers) {
    return undefined
  }

  const picked = [
    ...sections.flatMap(({ approved }) =>
      approved.map((part) => ({
        code: part.code,
        holds: part.isRemoved ? "removed" : part.holds,
      }))
    ),
    ...files.map((file) => ({
      code: file.code,
      holds: file.isRemoved ? "removed" : file.fileName,
    })),
  ].flatMap(({ code, holds }) => {
    const workbook = getTool(code.slice(0, code.indexOf(":")))?.workbook

    // SAFETY: Academy's tools are defined with a workbook of its own list.
    return workbook ? [{ code, workbook: workbook as Workbook, holds }] : []
  })

  const added =
    limitations && isMarked(toolId, "L")
      ? limitationsBy(limitations).map(([workbook, holds]) => ({
          code: limitationCode(workbook),
          workbook,
          holds,
        }))
      : []

  const sources = [
    ...new Map(
      [...picked, ...added].map(({ code, workbook, holds }) => [
        code,
        { code, workbook, hash: hashOf(holds) },
      ])
    ).values(),
  ].toSorted((one, other) => (one.code < other.code ? -1 : 1))

  const written = Object.fromEntries(
    Object.entries(answers).filter(([key]) => key !== PAGES_FIELD)
  )

  return { hash: hashOf({ written, sources }), sources }
}
