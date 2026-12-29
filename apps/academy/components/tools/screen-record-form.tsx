"use client"

import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import type { ReactNode } from "react"

import { RecordForm } from "@imhogen/ui/components/record-form"

import { SCREEN_SHEET_ID, useScreenAi } from "./screen-ai-context"
import { ScreenSuggestionsBox } from "./screen-suggestions-box"

type RecordFormProps = Parameters<typeof RecordForm>[0]

// Connects `RecordForm` with `ScreenAiProvider` so the AI suggestions box reacts live as
// the student types, disables editing while a decision saves, and re-mounts the sheet
// cleanly with accepted server values and fresh `updatedAt`.
export function ScreenRecordForm({
  tool,
  projectId,
  cycle,
  canWrite,
  save,
  sentBack,
  openForChange,
  notes,
}: {
  tool: ToolDefinition
  projectId: string
  cycle: number
  canWrite: boolean
  save: RecordFormProps["save"]
  sentBack?: string
  openForChange?: string
  notes?: ReactNode
}) {
  const ai = useScreenAi()!

  return (
    <div
      id={SCREEN_SHEET_ID}
      tabIndex={-1}
      className="scroll-mt-48 outline-none xl:scroll-mt-80"
    >
      <RecordForm
        key={
          canWrite ? `now-${ai.sheetGeneration}` : (ai.updatedAt ?? "read-only")
        }
        tool={tool}
        projectId={projectId}
        cycle={cycle}
        values={ai.sheetValues}
        recordId={ai.recordId}
        updatedAt={ai.updatedAt}
        canWrite={canWrite}
        canApprove={false}
        signable={[]}
        save={save}
        sentBack={sentBack}
        openForChange={openForChange}
        notes={
          <>
            {notes}
            <ScreenSuggestionsBox />
          </>
        }
        onValues={ai.onValues}
        onSaved={ai.onSaved}
        working={ai.working}
      />
    </div>
  )
}
