"use client"

import { createContext, useContext, type ReactNode } from "react"

import type { RawRow } from "@imhogen/ui/components/field-control"
import type { LeftCell } from "@imhogen/ui/lib/left-cells"
import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"

// What the record screens need from the app they run in and cannot know
// themselves: the sums the app's own tools work out as their sheet is typed,
// and where uploaded files are kept. The app puts it above its record
// screens; the ERM's is apps/erm/components/record-app.tsx.

// A file the app kept: the id a field holds, its name and its type.
export type StoredFile = { id: string; name: string; type: string }

// What an upload is: a record's file or signature, a large picture (up to
// 128MB, such as RND.D1.3's renders), or a drawing's scene and picture.
export type UploadKind = "file" | "large" | "drawing"

// The record a screen uploads onto.
export type UploadTarget = { projectId: string; toolId: string }

// Why the app refused an upload, in words for the person, such as "This phase is
// not open."
export class UploadRefusedError extends Error {}

// A row of a table as the form holds it while it is typed.
type FormRow = Readonly<RawRow>

// One input the app draws itself, in a field or in a cell of a table.
export type OwnControl = {
  field: string
  // The cell's column, and what its row and every row hold as they are typed.
  column?: string
  row?: FormRow
  rows?: readonly FormRow[]
  id: string
  // What it is, for a control that needs a name of its own.
  label: string
  value: string
  onChange: (value: string) => void
  required?: boolean
  invalid?: boolean
  describedBy?: string
}

// The address a file of a record opens at. `content` reads it through the
// app, such as a drawing's scene to open again.
export type FileAddress = (
  recordId: string,
  reference: string,
  content?: boolean
) => string

export function defaultFileAddress(
  recordId: string,
  reference: string,
  content = false
) {
  return `/api/files/${recordId}?ref=${encodeURIComponent(reference)}${
    content ? "&content=1" : ""
  }`
}

export type RecordApp = {
  // Undo and redo in the form, across its saves. `savedRows` is what becomes of a row an
  // undo brings back after a save had removed it: a new row with a new ID, or the same
  // one, for an app whose server still has it. `leaves` are the cells undo never touches,
  // such as a sign-off. Left out, the form has neither.
  undo?: { savedRows: "asNew" | "asTheyWere"; leaves?: readonly LeftCell[] }
  // Whether the tool's system cells follow what is typed, such as D1.14's
  // totals.
  hasLiveValues: (toolId: string) => boolean
  // What those cells show for what is typed so far: a field's value by its
  // key, and a table's rows with their system cells filled in. Undefined for
  // a tool with no such sums.
  liveValues: (toolId: string, values: JsonObject) => JsonObject | undefined
  // What is wrong with what is typed so far beyond the fields' own rules, such
  // as a cycle of Academy's plan that ends before it starts. Each shows under
  // its cell as it is typed, and the draft still saves. Asked only of a tool
  // with live values or computed cells. `tool` is the tool as the screen shows
  // it, its pick lists filled in. Left out, nothing is.
  problems?: (
    toolId: string,
    values: JsonObject,
    tool: ToolDefinition
  ) => FieldError[]
  // Whether nobody has typed anything yet, on this screen or the others its sums read, so
  // a summary of them opens with no red row. Left out, somebody has.
  isUntouched?: (
    toolId: string,
    values: JsonObject,
    tool: ToolDefinition
  ) => boolean
  // A picked ID opens nothing in this app, so one picked from another tool's rows is
  // plain text with its row's words on hover, not a button that opens it.
  picksWithoutPdf?: boolean
  // The rows a pick list offers may be removed while it is open to change, such
  // as in Academy, where the screens of a phase are drafts together. A picked
  // row that is gone can then be taken off, and picking another replaces it.
  picksMayGo?: boolean
  // The input of a field or cell the shared controls do not have, such as the record
  // pick of Academy's meeting minutes. Undefined for every other one.
  control?: (at: OwnControl) => ReactNode | undefined
  // On a phone a table of many columns stays a table, which scrolls sideways in a box of
  // its own. Left out, its rows are cards there.
  keepsTables?: boolean
  // Whether a row may be taken out of a table people add rows to. Left out, any may.
  mayRemoveRow?: (field: string, row: FormRow) => boolean
  // Whether a cell the app draws itself can still be used in a table that is only read,
  // such as the status of a task in final minutes. Left out, none can.
  staysOpen?: (field: string, column: string, row: FormRow) => boolean
  // Where a file of the record opens at. Defaults to `/api/files/<record>?ref=…`.
  fileAddress?: FileAddress
  // Uploads the files onto the record, telling the percent sent as it goes.
  // It throws when the upload fails: an UploadRefusedError when the app has its
  // own words for why, which the screen then shows.
  upload: (
    kind: UploadKind,
    files: File[],
    target: UploadTarget,
    onProgress?: (percent: number) => void
  ) => Promise<StoredFile[]>
}

const RecordAppContext = createContext<RecordApp | null>(null)

export function RecordAppProvider({
  app,
  children,
}: {
  app: RecordApp
  children: ReactNode
}) {
  return (
    <RecordAppContext.Provider value={app}>
      {children}
    </RecordAppContext.Provider>
  )
}

// How the app shows picks of another tool's rows: as the ERM does for a control
// with no app above it.
export function usePickStyle() {
  const app = useContext(RecordAppContext)

  return {
    withoutPdf: app?.picksWithoutPdf === true,
    mayGo: app?.picksMayGo === true,
  }
}

// What the app draws and decides itself in a form. Nothing with no app above it.
export function useOwnParts(): Pick<
  RecordApp,
  "control" | "keepsTables" | "mayRemoveRow" | "staysOpen"
> {
  return useContext(RecordAppContext) ?? {}
}

export function useFileAddress(): FileAddress {
  return useContext(RecordAppContext)?.fileAddress ?? defaultFileAddress
}

export function useRecordApp(): RecordApp {
  const app = useContext(RecordAppContext)

  if (!app) {
    throw new Error("A record screen needs a RecordAppProvider above it")
  }

  return app
}
