"use client"

import { createContext, useContext, type ReactNode } from "react"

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

export type RecordApp = {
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
  // A picked ID opens nothing in this app, so one picked from another tool's rows is
  // plain text with its row's words on hover, not a button that opens it.
  picksWithoutPdf?: boolean
  // The rows a pick list offers may be removed while it is open to change, such
  // as in Academy, where the screens of a phase are drafts together. A picked
  // row that is gone can then be taken off, and picking another replaces it.
  picksMayGo?: boolean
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

export function useRecordApp(): RecordApp {
  const app = useContext(RecordAppContext)

  if (!app) {
    throw new Error("A record screen needs a RecordAppProvider above it")
  }

  return app
}
